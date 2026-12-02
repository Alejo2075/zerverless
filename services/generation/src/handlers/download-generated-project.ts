import { createDocumentClient, createS3Client, getObjectText, presignGetUrl, putObject, Table } from "@zerverless/aws";
import { loadGenerationServiceEnv } from "@zerverless/config";
import { jsonResponse, NotFoundError, withErrorHandling } from "@zerverless/http";
import { createTelemetry } from "@zerverless/observability";
import archiver from "archiver";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

import { requirePathParameter, requireWorkspaceContext } from "../http/context.js";
import { GeneratedProjectRepository } from "../repositories/generated-project-repository.js";
import { MembershipReader } from "../repositories/membership-reader.js";

interface Deps {
  memberships: MembershipReader;
  generatedProjects: GeneratedProjectRepository;
  s3: ReturnType<typeof createS3Client>;
}

async function buildZip(
  s3: ReturnType<typeof createS3Client>,
  bucket: string,
  prefix: string,
  filePaths: string[],
): Promise<Buffer> {
  const archive = archiver("zip", { zlib: { level: 9 } });
  const chunks: Buffer[] = [];
  archive.on("data", (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<void>((resolve, reject) => {
    archive.on("end", () => resolve());
    archive.on("error", reject);
  });

  for (const path of filePaths) {
    const content = await getObjectText(s3, bucket, `${prefix}${path}`);
    archive.append(content, { name: path });
  }
  await archive.finalize();
  await done;

  return Buffer.concat(chunks);
}

/** Zips every file in the generated project (assembled once, cached at `zipS3Key`) and returns a presigned download URL. */
export function createDownloadGeneratedProjectHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const caller = await requireWorkspaceContext(event, deps.memberships, "viewer");
    const generatedProjectId = requirePathParameter(event, "generatedProjectId");

    const generatedProject = await deps.generatedProjects.get(caller.workspaceId, generatedProjectId);
    if (!generatedProject) {
      throw new NotFoundError(`Generated project "${generatedProjectId}" was not found.`);
    }

    let zipKey = generatedProject.zipS3Key;
    if (!zipKey) {
      zipKey = `${generatedProject.s3Prefix}_archive.zip`;
      const zip = await buildZip(
        deps.s3,
        generatedProject.s3Bucket,
        generatedProject.s3Prefix,
        generatedProject.files.map((file) => file.path),
      );
      await putObject(deps.s3, generatedProject.s3Bucket, zipKey, zip);
      await deps.generatedProjects.save({ ...generatedProject, zipS3Key: zipKey });
    }

    const downloadUrl = await presignGetUrl(deps.s3, generatedProject.s3Bucket, zipKey);
    return jsonResponse(200, { downloadUrl });
  };
}

const env = loadGenerationServiceEnv();
const { logger } = createTelemetry("generation-download-generated-project");
const table = new Table(createDocumentClient(), env.TABLE_NAME, env.GSI1_NAME);

export const handler = withErrorHandling(
  "services/generation",
  logger,
  createDownloadGeneratedProjectHandler({
    memberships: new MembershipReader(table),
    generatedProjects: new GeneratedProjectRepository(table),
    s3: createS3Client(process.env.AWS_REGION ?? "us-east-1"),
  }),
);
