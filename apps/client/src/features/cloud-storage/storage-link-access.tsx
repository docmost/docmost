import { memo, type ComponentType, type ReactNode } from "react";
import {
  isCloudStorageProvider,
  matchIntegrationLink,
  sanitizeCloudStorageUrl,
  type CloudStorageProvider,
} from "@docmost/editor-ext";
import type { NodeViewProps } from "@tiptap/react";
import { useUnfurl } from "@/features/editor/components/integration-link/use-unfurl";
import { useStorageAccess, type StorageAccess } from "./storage-access";
import { storageLinkReferenceUrl } from "./storage-service";

export function DropboxLinkDestination({
  url,
  children,
}: {
  url: string;
  children: (destination: string) => ReactNode;
}) {
  const reference = storageLinkReferenceUrl(url, "dropbox");
  const access = useStorageAccess("dropbox");
  const unfurl = useUnfurl(reference, access, "dropbox");
  const destination = unfurl.state === "loaded"
    ? sanitizeCloudStorageUrl(unfurl.data.url, "dropbox")
    : "";
  return children(destination);
}

type LinkProps = NodeViewProps & { storageAccess?: StorageAccess };
export function withStorageLinkAccess(View: ComponentType<LinkProps>) {
  function PrivateLink({ provider, props }: { provider: CloudStorageProvider; props: NodeViewProps }) {
    const storageAccess = useStorageAccess(provider);
    return <View {...props} storageAccess={storageAccess} />;
  }
  return memo(function IntegrationLink(props: NodeViewProps) {
    const { provider, url } = props.node.attrs;
    const candidate = isCloudStorageProvider(provider) ? provider : matchIntegrationLink(url)?.provider;
    return isCloudStorageProvider(candidate) ? (
      <PrivateLink provider={candidate} props={props} />
    ) : (
      <View {...props} />
    );
  });
}
