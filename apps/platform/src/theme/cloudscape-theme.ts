import { applyTheme } from "@cloudscape-design/components/theming";
import { applyDensity, applyMode, Density, Mode } from "@cloudscape-design/global-styles";
import { tokens } from "@zerverless/brand";

/**
 * docs/design-system.md's Scope rule only binds the console to the
 * marketing site's brand colors and typeface (Inter) — components,
 * spacing, and the folded-paper motif stay site-only, but radius is a
 * console-specific choice, not something that doc governs either way. The
 * console deliberately squares off every structural corner and replaces
 * Cloudscape's default blue accent (buttons, links, focus, selection) with
 * brand red everywhere except semantic status colors (success/warning/
 * error/info keep their own hues — collapsing those to one color would
 * make alerts and form validation indistinguishable). Token names below
 * were confirmed against the installed @cloudscape-design/components
 * theming types — don't add more without checking they actually exist
 * there first.
 */
export function initializeCloudscapeTheme(): void {
  const redTint = (opacity: number) => `rgba(246, 37, 0, ${opacity})`;

  applyTheme({
    theme: {
      tokens: {
        fontFamilyBase: "'Inter Variable', 'Inter', sans-serif",
        colorBackgroundLayoutMain: tokens.background,

        // Primary (filled) buttons
        colorBackgroundButtonPrimaryDefault: tokens.primary,
        colorBackgroundButtonPrimaryHover: tokens.primaryHover,
        colorBackgroundButtonPrimaryActive: tokens.primaryHover,
        colorBorderButtonPrimaryDefault: tokens.primary,
        colorBorderButtonPrimaryHover: tokens.primaryHover,
        colorTextButtonPrimaryDefault: tokens.primaryForeground,

        // Normal (outline) buttons — Cloudscape defaults these to blue.
        // Border alone isn't enough: the label text has its own token family
        // and was left on Cloudscape's default blue until now.
        colorBorderButtonNormalDefault: tokens.primary,
        colorBorderButtonNormalHover: tokens.primaryHover,
        colorBorderButtonNormalActive: tokens.primaryHover,
        colorBackgroundButtonNormalHover: redTint(0.06),
        colorBackgroundButtonNormalActive: redTint(0.12),
        colorTextButtonNormalDefault: tokens.primary,
        colorTextButtonNormalHover: tokens.primaryHover,
        colorTextButtonNormalActive: tokens.primaryHover,

        // Link (variant="link") buttons — e.g. the "Cancel" action in the
        // delete-confirmation modal — same blue-by-default gap as above.
        colorTextButtonLinkDefault: tokens.primary,
        colorTextButtonLinkHover: tokens.primaryHover,
        colorTextButtonLinkActive: tokens.primaryHover,
        colorBackgroundButtonLinkHover: redTint(0.06),
        colorBackgroundButtonLinkActive: redTint(0.12),

        // Text accents, links, focus rings, selection — also blue by default
        colorTextAccent: tokens.primary,
        colorTextLinkDefault: tokens.primary,
        colorTextLinkHover: tokens.primaryHover,
        colorTextLinkSecondaryDefault: tokens.primary,
        colorTextLinkSecondaryHover: tokens.primaryHover,
        colorTextLinkInfoDefault: tokens.primary,
        colorTextLinkInfoHover: tokens.primaryHover,
        colorBorderInputFocused: tokens.primary,
        colorBorderItemFocused: tokens.primary,
        colorBackgroundItemSelected: redTint(0.06),
        colorBackgroundControlChecked: tokens.primary,
        colorBackgroundLayoutToggleSelectedDefault: tokens.primary,
        colorBackgroundLayoutToggleSelectedHover: tokens.primaryHover,
        colorBackgroundLayoutToggleSelectedActive: tokens.primaryHover,

        // SideNavigation's selected item — the current-page highlight in the
        // console sidebar — is Cloudscape blue by default, same gap as
        // buttons/links above.
        colorBackgroundSideNavigationItemActive: redTint(0.12),
        colorBackgroundSideNavigationItemActiveCollapsed: redTint(0.12),
        colorTextSideNavigationItemActive: tokens.primary,
        colorTextSideNavigationItemActiveCollapsed: tokens.primary,

        // Square corners everywhere — leave focus-ring radii on round
        // controls (radio buttons, calendar days) alone.
        borderRadiusButton: "0px",
        borderRadiusContainer: "0px",
        borderRadiusInput: "0px",
        borderRadiusItem: "0px",
        borderRadiusDropdown: "0px",
        borderRadiusPopover: "0px",
        borderRadiusAlert: "0px",
        borderRadiusBadge: "0px",
        borderRadiusFlashbar: "0px",
        borderRadiusTiles: "0px",
        borderRadiusCardDefault: "0px",
        borderRadiusCardEmbedded: "0px",
        borderRadiusActionCardDefault: "0px",
        borderRadiusActionCardEmbedded: "0px",
        borderRadiusDropzone: "0px",
        borderRadiusTutorialPanelItem: "0px",
        borderRadiusToken: "0px",
        borderRadiusTokenInline: "0px",

        // Base-level dropdown styling (Select/Multiselect/Autosuggest — the
        // region and AWS-connection pickers use this). White/default
        // background, red text — a solid red background here was a bug: an
        // earlier fix for the TopNavigation profile menu (see the
        // "top-navigation" context below) set this at the *global* token
        // level instead of scoped to that one context, so it leaked into
        // every other dropdown in the app. Left unset,
        // colorBackgroundDropdownItemDefault stays Cloudscape's own neutral
        // default — only hover/selected and the text color are overridden.
        colorBackgroundDropdownItemHover: redTint(0.06),
        colorBackgroundDropdownItemSelected: redTint(0.12),
        colorTextDropdownItemDefault: tokens.primary,
        colorTextDropdownItemHighlighted: tokens.primary,
        // Every dropdown's own outer border — Cloudscape gray by default.
        colorBorderDropdownContainer: tokens.primary,

        // SegmentedControl (e.g. the Testing/Live environment switcher on
        // Create) — the selected segment is Cloudscape blue by default,
        // same gap as buttons/links above.
        colorBackgroundSegmentActive: tokens.primary,
        colorBackgroundSegmentHover: redTint(0.06),
        colorBorderSegmentActive: tokens.primary,
        colorTextSegmentActive: tokens.primaryForeground,
      },
      // TopNavigation's own root background (colorBackgroundContainerContent)
      // only responds to overrides scoped to its "top-navigation" visual
      // context (see TopNavigation's visualContext prop) — a top-level
      // override would recolor every container's background site-wide
      // instead.
      contexts: {
        "top-navigation": {
          tokens: {
            colorBackgroundContainerContent: tokens.primary,
            // Despite the profile dropdown portaling outside this context's
            // DOM subtree (see the comment above), Cloudscape still applies
            // an `.awsui-context-top-navigation` class to it and ships its
            // own dropdown-item color rules under that selector — confirmed
            // via computed-style inspection, those rules have higher
            // specificity than the global tokens above and were winning,
            // rendering the profile menu in dark neutrals instead of red.
            // Repeating the tokens here is what actually reaches the panel.
            // White background with red text by default, inverting to a
            // solid brand-red background with white text on hover/selected
            // — confirmed against real screenshots as the intended look
            // (a lighter tint read as washed-out/wrong once the border was
            // also brand red — see colorBorderDropdownContainer below).
            colorBackgroundDropdownItemDefault: tokens.background,
            colorBackgroundDropdownItemHover: tokens.primary,
            colorBackgroundDropdownItemSelected: tokens.primary,
            colorTextDropdownItemDefault: tokens.primary,
            colorTextDropdownItemHighlighted: tokens.primaryForeground,
            // Every dropdown's own outer border — Cloudscape gray by
            // default; needs restating here for the same context-scoping
            // reason as everything else in this block.
            colorBorderDropdownContainer: tokens.primary,
            // Non-highlighted items in a multi-item top-nav dropdown (e.g.
            // the workspace switcher) render via a *different* token family
            // than colorTextDropdownItem* — Cloudscape treats this context's
            // dropdown text as "inverted" (assuming a dark backdrop) even
            // though the panel background above is white. Left in place for
            // correctness/documentation even though it doesn't actually
            // reach these elements in practice — see injectTopNavigationCssOverrides below.
            colorTextInteractiveInvertedDefault: tokens.primary,
            colorTextInteractiveInvertedHover: tokens.primaryForeground,
            // The trigger button's own label+icon turn Cloudscape blue while
            // its dropdown is open ("expanded" state) — driven by
            // colorTextAccent. Unlike the dropdown *panel* below (white
            // background, wants red text), this trigger sits directly on
            // the still-red header background — it needs to stay white,
            // not switch to red (red-on-red is invisible; confirmed via a
            // real screenshot after initially getting this backwards). Same
            // "doesn't actually reach via the token alone" caveat as above.
            colorTextAccent: tokens.primaryForeground,
          },
        },
      },
    },
  });

  // Brand tokens have no dark-mode variant — stay in Light mode.
  applyMode(Mode.Light);
  // Cloudscape's default — no stated requirement to change it.
  applyDensity(Density.Comfortable);

  injectTopNavigationCssOverrides();
}

/**
 * `colorTextAccent` and `colorTextInteractiveInvertedDefault` above are set
 * correctly on the `.awsui-context-top-navigation` element (confirmed via
 * computed-style inspection: the CSS custom properties they generate do
 * carry our intended value at that element) — but TopNavigation's own
 * internal component styles re-declare the *same* CSS custom properties
 * again, closer to the actual button/menu-item elements, which wins the
 * cascade and silences our context-level override for exactly these two
 * tokens (every other token in the "top-navigation" context above reaches
 * its target fine, including colorTextDropdownItemHighlighted — the
 * highlighted/selected item's white text). This is a Cloudscape
 * limitation, not a config mistake — confirmed by walking
 * document.styleSheets at runtime and finding a second, more-local
 * definition of the same custom property names.
 *
 * Raw CSS is the only way to win that fight. Targets Cloudscape's *stable*
 * class-name prefix convention (`awsui_<name>_<hash>`) via an attribute
 * "contains" selector, not the full hashed class name, since the hash
 * suffix changes on every Cloudscape version bump — the prefix is the part
 * of their naming convention that's actually meant to stay stable. Revisit
 * if a future @cloudscape-design/components upgrade changes this
 * convention or (better) exposes an official override for these two tokens
 * that actually reaches TopNavigation's internals.
 */
function injectTopNavigationCssOverrides(): void {
  if (document.getElementById("zerverless-top-navigation-overrides")) return;

  const style = document.createElement("style");
  style.id = "zerverless-top-navigation-overrides";
  style.textContent = `
    .awsui-context-top-navigation button[class*="awsui_expanded_"],
    .awsui-context-top-navigation button[class*="awsui_expanded_"] * {
      color: ${tokens.primaryForeground} !important;
    }
    .awsui-context-top-navigation li[class*="awsui_item-element_"]:not([class*="awsui_highlighted_"]) span[class*="awsui_menu-item_"] {
      color: ${tokens.primary} !important;
    }
    /* The dropdown panel's own border-color falls back to currentColor,
       which resolves through the same "inverted" text color that doesn't
       reach via colorTextInteractiveInvertedDefault (see the doc comment
       above) — gray instead of red. colorBorderDropdownContainer in the
       theme config above is the semantically-correct token, but doesn't
       reach this wrapper either; force it directly. */
    .awsui-context-top-navigation [class*="awsui_dropdown-content-wrapper_"] {
      border-color: ${tokens.primary} !important;
      /* Cloudscape also drops a soft dark (near-black, 10% opacity) elevation
         shadow around this panel, not themeable via any token — at normal
         screen size/zoom it reads as a second, darker gray border sitting
         just outside the red one rather than a subtle shadow. Drop it
         entirely; the red border alone is enough definition against the
         white page background. */
      box-shadow: none !important;
    }
  `;
  document.head.appendChild(style);
}
