import { ReactNode } from "react";
import {
  AzureDevOpsIcon,
  FigmaIcon,
  GithubIcon,
  GitlabIcon,
  GoogleDocsIcon,
  JiraIcon,
  LinearIcon,
  Microsoft365Icon,
  SlackIcon,
} from "@/components/icons";
import { IconPuzzle } from "@tabler/icons-react";

export function BoxIcon({ size = 24 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" fill="none" stroke="#1473e6" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M2.3 8v10"/><circle cx="6.4" cy="18.1" r="4.1"/><circle cx="16.4" cy="18.1" r="4.1"/><path d="m22.5 14 7.2 8.2m0-8.2-7.2 8.2"/>
  </svg>;
}

export function DropboxIcon({ size = 24 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="#0061ff">
    <path d="M6.1 2 0.3 5.8l5.8 3.7 5.9-3.7zM17.9 2 12 5.8l5.9 3.7 5.8-3.7zM6.1 9.5.3 13.3l5.8 3.8 5.9-3.8zm11.8 0L12 13.3l5.9 3.8 5.8-3.8zM12 14.7l-5.9 3.8 5.9 3.8 5.9-3.8z"/>
  </svg>;
}

const integrationIconMap: Record<string, (size: number) => ReactNode> = {
  box: (size) => <BoxIcon size={size} />,
  dropbox: (size) => <DropboxIcon size={size} />,
  github: (size) => <GithubIcon size={size} />,
  gitlab: (size) => <GitlabIcon size={size} />,
  slack: (size) => <SlackIcon size={size} />,
  linear: (size) => <LinearIcon size={size} />,
  jira: (size) => <JiraIcon size={size} />,
  figma: (size) => <FigmaIcon size={size} />,
  google_docs: (size) => <GoogleDocsIcon size={size} />,
  azure_devops: (size) => <AzureDevOpsIcon size={size} />,
  microsoft_365: (size) => <Microsoft365Icon size={size} />,
};

export function getIntegrationIcon(
  type: string,
  size: number,
): ReactNode {
  // The type can come from a document; ignore inherited keys like "constructor".
  if (Object.prototype.hasOwnProperty.call(integrationIconMap, type)) {
    return integrationIconMap[type](size);
  }
  return <IconPuzzle size={size} stroke={1.5} />;
}
