import {
  IconBrandOpenai,
  IconBrandVscode,
  IconCube,
  IconPlugConnected,
  IconSparkles,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { CustomAvatar } from "@/components/ui/custom-avatar";
import type {
  IPageHistory,
  IPageHistoryAttribution,
  IPageHistoryUser,
} from "../types/page.types";
import classes from "./css/history.module.css";

const mcpClients = {
  claude: {
    name: "Claude",
    color: "#ca6543",
    icon: (
      <svg
        width="17"
        height="17"
        viewBox="0 0 20 20"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      >
        <path d="M10 10V2M10 10 14 2.3M10 10 16.2 5.7M10 10 18.3 9M10 10 17.5 12.8M10 10 15.8 16.5M10 10 11.8 17.3M10 10 8 18.2M10 10 4.7 16M10 10 1.9 13.1M10 10 2.6 9.1M10 10 3.1 5.2M10 10 6.3 2.9" />
      </svg>
    ),
  },
  chatgpt: {
    name: "ChatGPT",
    color: "#18775e",
    icon: <IconBrandOpenai size={19} stroke={1.9} />,
  },
  cursor: {
    name: "Cursor",
    color: "#394150",
    icon: <IconCube size={17} />,
  },
  vscode: {
    name: "VS Code",
    color: "#0078b9",
    icon: <IconBrandVscode size={18} />,
  },
};

type History = Pick<
  IPageHistory,
  "contributors" | "lastUpdatedBy" | "attributions"
>;

function getSource({ source, client }: IPageHistoryAttribution) {
  if (source === "docmost_ai") {
    return {
      name: "Docmost AI",
      color: "var(--mantine-primary-color-filled)",
      icon: <IconSparkles size={18} stroke={1.9} />,
    };
  }
  if (source === "mcp") {
    if (Object.prototype.hasOwnProperty.call(mcpClients, client)) {
      return mcpClients[client];
    }
    return {
      name: "MCP",
      color: "#525d70",
      icon: <IconPlugConnected size={17} stroke={1.9} />,
    };
  }
}

function getContributions({ contributors, attributions, lastUpdatedBy }: History) {
  const users = new Map(contributors?.map((user) => [user.id, user]));
  const attributed = new Set<string>();
  const rows = new Map<
    string,
    { user: IPageHistoryUser | null; source?: ReturnType<typeof getSource> }
  >();

  for (const edit of attributions ?? []) {
    const source = getSource(edit);
    const user =
      users.get(edit.userId) ??
      (lastUpdatedBy?.id === edit.userId ? lastUpdatedBy : null);
    rows.set(`${edit.userId}:${source?.name ?? "editor"}`, { user, source });
    attributed.add(edit.userId);
  }

  for (const [id, user] of users) {
    if (!attributed.has(id)) rows.set(id, { user });
  }
  if (!rows.size) rows.set("last", { user: lastUpdatedBy });
  return rows;
}

export default function HistoryContributors({ history }: { history: History }) {
  const { t } = useTranslation();

  return Array.from(getContributions(history), ([key, { user, source }]) => {
    const name = user?.name || t("Unknown user");
    const label = source
      ? t("{{source}} with {{name}}", { source: source.name, name })
      : name;
    const title =
      source && source.name !== "Docmost AI" && source.name !== "MCP"
        ? t("{{client}} via MCP with {{name}}", { client: source.name, name })
        : label;

    return (
      <span key={key} className={classes.contributor} title={title}>
        <span
          aria-hidden="true"
          className={source ? classes.source : undefined}
          style={{ backgroundColor: source?.color }}
        >
          {source?.icon}
          <CustomAvatar
            component="span"
            size={source ? 15 : 24}
            name={user?.name ?? ""}
            avatarUrl={user?.avatarUrl}
          />
        </span>
        <span className={classes.contributorName}>{label}</span>
      </span>
    );
  });
}
