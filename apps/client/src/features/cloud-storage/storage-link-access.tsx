import { memo, type ComponentType } from "react";
import { isCloudStorageProvider, matchIntegrationLink, type CloudStorageProvider } from "@docmost/editor-ext";
import type { NodeViewProps } from "@tiptap/react";
import { useStorageAccess, type StorageAccess } from "./storage-access";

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
