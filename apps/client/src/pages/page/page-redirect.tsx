import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useEffect } from "react";
import { usePageQuery } from "@/features/page/queries/page-query";
import { buildPageUrl } from "@/features/page/page.utils.ts";
import { extractPageSlugId } from "@/lib";
import { Error404 } from "@/components/ui/error-404.tsx";
import { PageLoading } from "./page-loading";

export default function PageRedirect() {
  const { pageSlug } = useParams();
  const { search, hash } = useLocation();
  const {
    data: page,
    isError,
  } = usePageQuery({ pageId: extractPageSlugId(pageSlug) });
  const navigate = useNavigate();

  useEffect(() => {
    if (page) {
      const pageUrl = buildPageUrl(page.space.slug, page.slugId, page.title);
      navigate({ pathname: pageUrl, search, hash }, { replace: true });
    }
  }, [page, search, hash, navigate]);

  if (isError) {
    return <Error404 />;
  }

  return <PageLoading page={page} />;
}
