import type { CSSProperties } from "react";
import { Stack, Text, Title, type TitleOrder } from "@mantine/core";
import {
  IconChevronDown,
  IconFileText,
  IconLock,
  IconPlus,
  IconSearch,
  IconSettings,
  IconTrash,
  IconUser,
} from "@tabler/icons-react";
import {
  docmostColors,
  docmostFocus,
  docmostFontFamily,
  docmostFontFeatures,
  docmostIcon,
  docmostMantineRemaps,
  docmostMantineShadows,
  docmostRadius,
  docmostRadiusScale,
  docmostShadows,
  docmostSpacing,
  docmostStatusColors,
  docmostType,
  type DocmostStatusColor,
  type DocmostTypeRole,
} from "../tokens";
import { titleLetterSpacing } from "../components/Title";
import { KitGroup, KitSection, StateGrid } from "./kit-primitives";
import { contrastRatio, describeContrast, kebab, docmostVar } from "./kit-utils";
import classes from "./ui-kit.module.css";

const capitalize = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

function ColorSwatch({ name, value }: { name: string; value: string }) {
  const ratio = contrastRatio(value, docmostColors.panel);
  // A translucent token is shown over the panel color, the way the UI layers it.
  const background =
    ratio === null ? `linear-gradient(${docmostVar(name)}, ${docmostVar(name)}), ${docmostVar("panel")}` : docmostVar(name);
  return (
    <div className={classes.swatch}>
      <div className={classes.chip} style={{ background }} />
      <div>
        <Text size="sm" fw={500}>
          {name}
        </Text>
        <Text size="xs" ff="monospace">
          --docmost-{kebab(name)}: {value}
        </Text>
        <Text size="xs" c="dimmed">
          {ratio === null ? "Shown on panel, no ratio for a translucent color" : `${describeContrast(ratio)} on panel`}
        </Text>
      </div>
    </div>
  );
}

function SemanticSwatch({ name, token }: { name: string; token: keyof typeof docmostColors }) {
  const value = docmostColors[token];
  const ratio = contrastRatio(value, docmostColors.panel);
  return (
    <div className={classes.swatch}>
      <div className={classes.chip} style={{ background: `var(${name})` }} />
      <div>
        <Text size="sm" fw={500} ff="monospace">
          {name}
        </Text>
        <Text size="xs" ff="monospace">
          {token}: {value}
        </Text>
        <Text size="xs" c="dimmed">
          {ratio === null ? "Translucent" : `${describeContrast(ratio)} on panel`}
        </Text>
      </div>
    </div>
  );
}

function typeStyle(role: DocmostTypeRole): CSSProperties {
  const name = `--docmost-${kebab(role)}`;
  return {
    fontSize: `var(${name}-size)`,
    fontWeight: `var(${name}-weight)`,
    lineHeight: `var(${name}-line-height)`,
    letterSpacing: docmostType[role].letterSpacing ? `var(${name}-letter-spacing)` : undefined,
  };
}

const TYPE_ROLES = Object.keys(docmostType) as DocmostTypeRole[];
const TITLE_ORDERS: TitleOrder[] = [1, 2, 3, 4, 5, 6];
const titleRole = (order: TitleOrder) =>
  order === 1 ? "display text, Mantine's 34px / 700" : order <= 3 ? "page title" : "section title";
const STATUS_COLORS = Object.keys(docmostStatusColors) as DocmostStatusColor[];
const ICONS = [IconSearch, IconPlus, IconSettings, IconTrash, IconLock, IconUser, IconFileText, IconChevronDown];
const ICON_STROKES = [
  { stroke: docmostIcon.strokeEmpty, label: `${docmostIcon.strokeEmpty}: empty states` },
  { stroke: docmostIcon.stroke, label: `${docmostIcon.stroke}: Docmost default` },
  { stroke: 2, label: `2: Tabler's default, drawn at ${docmostIcon.stroke} by the global rule` },
];
const RADIUS_SCALE = Object.entries(docmostRadiusScale) as [keyof typeof docmostRadiusScale, number][];
// Mantine's xl keeps its own shadow in both schemes.
const THEME_SHADOWS = [...Object.entries(docmostMantineShadows), ["xl", "Mantine's"]] as [string, string][];

export function FoundationsSection() {
  return (
    <KitSection id="foundations" title="Foundations">
      <Text size="sm" c="dimmed">
        Colors, status colors and shadows exist in the light scheme only, so their samples are empty in dark mode.
      </Text>

      <KitGroup title="Colors" description={`Contrast is measured against panel (${docmostColors.panel}).`}>
        <div className={classes.swatchGrid}>
          {Object.entries(docmostColors).map(([name, value]) => (
            <ColorSwatch key={name} name={name} value={value} />
          ))}
        </div>
      </KitGroup>

      <KitGroup
        title="Mantine semantic colors"
        description="Remapped to Docmost colors in the light scheme. Dark keeps Mantine's values."
      >
        <div className={classes.swatchGrid}>
          {Object.entries(docmostMantineRemaps).map(([name, token]) => (
            <SemanticSwatch key={name} name={name} token={token} />
          ))}
        </div>
      </KitGroup>

      <KitGroup title="Status colors" description="Text color on its own background.">
        <StateGrid
          cells={STATUS_COLORS.map((color) => {
            const { bg, text } = docmostStatusColors[color];
            const ratio = contrastRatio(text, bg);
            return {
              label: `${capitalize(color)}: ${ratio === null ? "no ratio for a translucent background" : describeContrast(ratio)}`,
              node: (
                <span
                  className={classes.statusPill}
                  style={{ backgroundColor: `var(--docmost-status-${color}-bg)`, color: `var(--docmost-status-${color}-text)` }}
                >
                  <span className={classes.statusDot} aria-hidden />
                  {capitalize(color)}
                </span>
              ),
            };
          })}
        />
      </KitGroup>

      <KitGroup title="Type scale" description={`${docmostFontFamily} with font-feature-settings ${docmostFontFeatures}.`}>
        <Stack gap="md">
          {TYPE_ROLES.map((role) => {
            const spec = docmostType[role];
            return (
              <div key={role}>
                <Text size="xs" c="dimmed">
                  {role}: {spec.size}px / {spec.weight} / {spec.lineHeight}
                  {spec.letterSpacing ? ` / ${spec.letterSpacing}` : ""}
                </Text>
                <p className={classes.typeSample} style={typeStyle(role)}>
                  Quarterly planning notes for the design team
                </p>
              </div>
            );
          })}
        </Stack>
      </KitGroup>

      <KitGroup
        title="Titles"
        description="Mantine Title by order, drawn as divs so the samples stay out of the page outline."
      >
        <Stack gap="md">
          {TITLE_ORDERS.map((order) => (
            <div key={order}>
              <Text size="xs" c="dimmed">
                Order {order}: {titleRole(order)}
                {titleLetterSpacing({ order }) ? ` / ${titleLetterSpacing({ order })}` : ""}
              </Text>
              <Title order={order} component="div">
                Quarterly planning notes
              </Title>
            </div>
          ))}
        </Stack>
      </KitGroup>

      <KitGroup title="Radius">
        <StateGrid
          cells={Object.entries(docmostRadius).map(([key, px]) => ({
            label: `${key}: ${px}px`,
            node: <div className={classes.radiusBox} style={{ borderRadius: `var(--docmost-radius-${kebab(key)})` }} />,
          }))}
        />
      </KitGroup>

      <KitGroup
        title="Radius scale"
        description="Mantine's radius scale; sm is the default radius, so components without a radius prop are 8px."
      >
        <StateGrid
          cells={RADIUS_SCALE.map(([size, px]) => ({
            label: `${size}: ${px}px${size === "sm" ? ", the default" : ""}`,
            node: <div className={classes.radiusBox} style={{ borderRadius: `var(--mantine-radius-${size})` }} />,
          }))}
        />
      </KitGroup>

      <KitGroup title="Shadows" description="On the canvas color, the background panels sit on.">
        <div className={classes.shadowStage}>
          <StateGrid
            cells={Object.keys(docmostShadows).map((key) => ({
              label: key,
              node: <div className={classes.shadowCard} style={{ boxShadow: `var(--docmost-shadow-${kebab(key)})` }} />,
            }))}
          />
        </div>
      </KitGroup>

      <KitGroup
        title="Theme shadows"
        description="Mantine's shadow scale: the four Docmost shadows in light, Mantine's own in dark and at xl."
      >
        <div className={classes.shadowStage}>
          <StateGrid
            cells={THEME_SHADOWS.map(([size, token]) => ({
              label: `${size}: ${token}`,
              node: <div className={classes.shadowCard} style={{ boxShadow: `var(--mantine-shadow-${size})` }} />,
            }))}
          />
        </div>
      </KitGroup>

      <KitGroup title="Spacing">
        <Stack gap="xs">
          {Object.entries(docmostSpacing).map(([key, px]) => (
            <div key={key} className={classes.spaceRow}>
              <div className={classes.spaceBar} style={{ width: `var(--docmost-space-${kebab(key)})` }} />
              <Text size="xs">
                {key}: {px}px
              </Text>
            </div>
          ))}
        </Stack>
      </KitGroup>

      <KitGroup title="Focus" description="Static samples of the Docmost focus treatments.">
        <StateGrid
          cells={[
            {
              label: `Field: accent border and ${docmostFocus.ring}px accent ring`,
              node: <div className={classes.focusField}>Focused field</div>,
            },
            {
              label: `Everything else: ${docmostFocus.outline}px accent outline, ${docmostFocus.offset}px offset`,
              node: <div className={classes.focusButton}>Focused button</div>,
            },
          ]}
        />
      </KitGroup>

      <KitGroup title="Icons" description={`Tabler icons at ${docmostIcon.size}px.`}>
        <Stack gap="sm">
          {ICON_STROKES.map(({ stroke, label }) => (
            <div key={stroke} className={classes.iconRow}>
              {ICONS.map((Icon, index) => (
                <Icon key={index} size={docmostIcon.size} stroke={stroke} aria-hidden />
              ))}
              <Text size="xs" c="dimmed">
                Stroke {label}
              </Text>
            </div>
          ))}
        </Stack>
      </KitGroup>
    </KitSection>
  );
}
