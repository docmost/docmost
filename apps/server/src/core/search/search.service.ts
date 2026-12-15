import { Injectable } from '@nestjs/common';
import { SearchDTO, SearchSuggestionDTO } from './dto/search.dto';
import {
  BreadcrumbItemDto,
  SearchResponseDto,
} from './dto/search-response.dto';
import { InjectKysely } from 'nestjs-kysely';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { sql } from 'kysely';
import { PageRepo } from '@docmost/db/repos/page/page.repo';
import { SpaceMemberRepo } from '@docmost/db/repos/space/space-member.repo';
import { ShareRepo } from '@docmost/db/repos/share/share.repo';
import { PagePermissionRepo } from '@docmost/db/repos/page/page-permission.repo';
import {
  resolveVerificationStatus,
  VerificationStatus,
} from '../page/verification/page-verification-status.utils';
import { verifiedPageFilter } from '@docmost/db/repos/page/verified-page-filter';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const tsquery = require('pg-tsquery')();

@Injectable()
export class SearchService {
  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private pageRepo: PageRepo,
    private shareRepo: ShareRepo,
    private spaceMemberRepo: SpaceMemberRepo,
    private pagePermissionRepo: PagePermissionRepo,
  ) {}

  async searchPage(
    searchParams: SearchDTO,
    opts: {
      userId?: string;
      workspaceId: string;
      publicPageIds?: string[];
    },
  ): Promise<{ items: SearchResponseDto[] }> {
    const query = searchParams.query?.trim() ?? '';
    const labelIds = [...new Set(searchParams.labelIds ?? [])];
    // selected filters (labels, creator, verified) are browsable without a query
    const browseByFilters =
      query.length < 1 &&
      (labelIds.length > 0 ||
        Boolean(searchParams.creatorId) ||
        searchParams.verifiedOnly === true);

    if (query.length < 1 && !browseByFilters) {
      return { items: [] };
    }
    const searchQuery = tsquery(query + '*');
    const titleOnly = searchParams.titleOnly === true;
    const titleQuery = query;
    // escape LIKE wildcards; ranking keeps the raw query
    const titleLikeQuery = query.replace(/[\\%_]/g, '\\$&');

    const rankColumn = browseByFilters
      ? sql<number>`0`.as('rank')
      : titleOnly
        ? sql<number>`word_similarity(lower(${titleQuery}), lower(pages.title))`.as(
            'rank',
          )
        : sql<number>`ts_rank(tsv, to_tsquery('english', f_unaccent(${searchQuery})))`.as(
            'rank',
          );

    let queryResults = this.db
      .selectFrom('pages')
      .select([
        'id',
        'slugId',
        'title',
        'icon',
        'parentPageId',
        'creatorId',
        'createdAt',
        'updatedAt',
        rankColumn,
      ])
      .$if(!browseByFilters && !titleOnly, (qb) =>
        qb.where(
          'tsv',
          '@@',
          sql<string>`to_tsquery('english', f_unaccent(${searchQuery}))`,
        ),
      )
      .$if(!browseByFilters && titleOnly, (qb) =>
        qb.where((eb) =>
          eb(
            sql`lower(pages.title)`,
            'like',
            sql`lower(${`%${titleLikeQuery}%`})`,
          ),
        ),
      )
      .$if(Boolean(searchParams.creatorId), (qb) =>
        qb.where('creatorId', '=', searchParams.creatorId),
      )
      .$if(labelIds?.length > 0, (qb) =>
        qb.where(
          'id',
          'in',
          this.db
            .selectFrom('pageLabels')
            .select('pageId')
            .where('labelId', 'in', labelIds),
        ),
      )
      .$if(searchParams.verifiedOnly === true, (qb) =>
        qb.where((eb) => verifiedPageFilter(eb)),
      )
      .where('deletedAt', 'is', null)
      .$if(browseByFilters, (qb) => qb.orderBy('updatedAt', 'desc'))
      .$if(!browseByFilters, (qb) => qb.orderBy('rank', 'desc'))
      .limit(searchParams.limit || 25)
      .offset(searchParams.offset || 0);

    if (!searchParams.shareId && !opts.publicPageIds) {
      queryResults = queryResults.select((eb) =>
        this.pageRepo.withSpace(eb, { includeArchivedAt: true }),
      );
    }

    if (searchParams.spaceId && opts.userId) {
      queryResults = queryResults.where('spaceId', '=', searchParams.spaceId);
    } else if (opts.userId && !searchParams.spaceId) {
      // only search spaces the user is a member of
      queryResults = queryResults
        .where(
          'spaceId',
          'in',
          this.spaceMemberRepo.getUserSpaceIdsQuery(opts.userId, {
            excludeArchived: !searchParams.includeArchived,
          }),
        )
        .where('workspaceId', '=', opts.workspaceId);
    } else if (opts.publicPageIds && !opts.userId) {
      // Public space search: the allowed id set is computed from live DB
      // state by the controller on every request.
      if (opts.publicPageIds.length === 0) {
        return { items: [] };
      }
      queryResults = queryResults
        .where('id', 'in', opts.publicPageIds)
        .where('workspaceId', '=', opts.workspaceId);
    } else if (searchParams.shareId && !searchParams.spaceId && !opts.userId) {
      // search in shares
      const shareId = searchParams.shareId;
      const share = await this.shareRepo.findById(shareId);
      if (!share || share.workspaceId !== opts.workspaceId) {
        return { items: [] };
      }

      const isRestricted =
        await this.pagePermissionRepo.hasRestrictedAncestor(share.pageId);
      if (isRestricted) {
        return { items: [] };
      }

      const pageIdsToSearch = [];
      if (share.includeSubPages) {
        const pageList = await this.pageRepo.getPageAndDescendantsExcludingRestricted(
          share.pageId,
          {
            includeContent: false,
          },
        );

        pageIdsToSearch.push(...pageList.map((page) => page.id));
      } else {
        pageIdsToSearch.push(share.pageId);
      }

      if (pageIdsToSearch.length > 0) {
        queryResults = queryResults
          .where('id', 'in', pageIdsToSearch)
          .where('workspaceId', '=', opts.workspaceId);
      } else {
        return { items: [] };
      }
    } else {
      return { items: [] };
    }

    //@ts-ignore
    let results: any[] = await queryResults.execute();

    // Filter results by page-level permissions (if user is authenticated)
    if (opts.userId && results.length > 0) {
      const pageIds = results.map((r: any) => r.id);
      const accessibleIds =
        await this.pagePermissionRepo.filterAccessiblePageIds({
          pageIds,
          userId: opts.userId,
          spaceId: searchParams.spaceId,
        });
      const accessibleSet = new Set(accessibleIds);
      results = results.filter((r: any) => accessibleSet.has(r.id));
    }

    if (!browseByFilters && !titleOnly && results.length > 0) {
      const highlights = await this.db
        .selectFrom('pages')
        .select([
          'id',
          sql<string>`ts_headline('english', substring(text_content, 1, 100000), to_tsquery('english', f_unaccent(${searchQuery})),'MinWords=9, MaxWords=10, MaxFragments=3')`.as(
            'highlight',
          ),
        ])
        .where(
          'id',
          'in',
          results.map((r: any) => r.id),
        )
        .execute();
      const highlightById = new Map(highlights.map((h) => [h.id, h.highlight]));
      for (const result of results) {
        result.highlight = highlightById.get(result.id) ?? '';
      }
    }

    // members only: ancestors above a share root or in a public space search
    // were never shared, so anonymous searches must not see them
    const withBreadcrumbs =
      searchParams.includeBreadcrumbs === true && Boolean(opts.userId);
    const pageIdsWithParent = withBreadcrumbs
      ? results.filter((r: any) => r.parentPageId).map((r: any) => r.id)
      : [];

    const breadcrumbMap =
      pageIdsWithParent.length > 0
        ? await this.getBreadcrumbsForPages(pageIdsWithParent)
        : new Map<string, BreadcrumbItemDto[]>();

    //@ts-ignore
    const searchResults = results.map((result: SearchResponseDto) => {
      result.wholeWord = true
      if (withBreadcrumbs) {
        result.breadcrumbs = breadcrumbMap.get(result.id) ?? [];
      }
      if (!result.highlight) {
        result.highlight = '';
        result.matchedText = [];
        return result;
      }

      result.highlight = result.highlight
        .replace(/\r\n|\r|\n/g, ' ')
        .replace(/\s+/g, ' ');

      result.matchedText = [
        ...new Set(
          Array.from(
            result.highlight.matchAll(/<b>([^<]*)<\/b>/gi),
            (match) => match[1],
          ),
        ),
      ];

      return result;
    });

    return { items: searchResults };
  }

  async searchSuggestions(
    suggestion: SearchSuggestionDTO,
    userId: string,
    workspaceId: string,
  ) {
    let users = [];
    let groups = [];
    let pages = [];

    const limit = suggestion?.limit || 10;
    const query = suggestion.query.toLowerCase().trim();

    if (suggestion.includeUsers) {
      const userQuery = this.db
        .selectFrom('users')
        .select(['id', 'name', 'email', 'avatarUrl'])
        .where('workspaceId', '=', workspaceId)
        .where('deletedAt', 'is', null)
        .$if(!suggestion.includeDeactivatedUsers, (qb) =>
          qb.where('deactivatedAt', 'is', null),
        )
        .where((eb) =>
          eb.or([
            eb(
              sql`LOWER(f_unaccent(users.name))`,
              'like',
              sql`LOWER(f_unaccent(${`%${query}%`}))`,
            ),
            eb(sql`users.email`, 'ilike', sql`f_unaccent(${`%${query}%`})`),
          ]),
        )
        .limit(limit);

      users = await userQuery.execute();
    }

    if (suggestion.includeGroups) {
      groups = await this.db
        .selectFrom('groups')
        .select(['id', 'name', 'description'])
        .where((eb) =>
          eb(
            sql`LOWER(f_unaccent(groups.name))`,
            'like',
            sql`LOWER(f_unaccent(${`%${query}%`}))`,
          ),
        )
        .where('workspaceId', '=', workspaceId)
        .limit(limit)
        .execute();
    }

    if (suggestion.includePages) {
      let pageSearch = this.db
        .selectFrom('pages')
        .select(['id', 'slugId', 'title', 'icon', 'spaceId'])
        .select((eb) => this.pageRepo.withSpace(eb))
        .where((eb) =>
          eb(
            sql`LOWER(f_unaccent(pages.title))`,
            'like',
            sql`LOWER(f_unaccent(${`%${query}%`}))`,
          ),
        )
        .where('deletedAt', 'is', null)
        .where('workspaceId', '=', workspaceId)
        .limit(limit);

      // search all spaces the user has access to, prioritizing the current space
      // archived spaces are left out, except the current one
      const userSpaceIds = await this.spaceMemberRepo.getUserSpaceIds(userId, {
        excludeArchived: true,
        keepArchivedSpaceId: suggestion.spaceId,
      });

      if (userSpaceIds?.length > 0) {
        pageSearch = pageSearch.where('spaceId', 'in', userSpaceIds);

        if (suggestion?.spaceId) {
          pageSearch = pageSearch.orderBy(
            sql`CASE WHEN pages."space_id" = ${suggestion.spaceId} THEN 0 ELSE 1 END`,
            'asc',
          );
        }

        pages = await pageSearch.execute();
      }

      // Filter by page-level permissions
      if (pages.length > 0) {
        const pageIds = pages.map((p) => p.id);
        const accessibleIds =
          await this.pagePermissionRepo.filterAccessiblePageIds({
            pageIds,
            userId,
          });
        const accessibleSet = new Set(accessibleIds);
        pages = pages.filter((p) => accessibleSet.has(p.id));
      }
    }

    return { users, groups, pages };
  }

  async withVerificationStatus<T extends { id: string }>(
    items: T[],
  ): Promise<Array<T & { verificationStatus?: VerificationStatus }>> {
    if (items.length === 0) return items;

    const rows = await this.db
      .selectFrom('pageVerifications')
      .select(['pageId', 'type', 'status', 'expiresAt', 'invalidatedAt'])
      .where(
        'pageId',
        'in',
        items.map((item) => item.id),
      )
      .execute();
    const statusByPageId = new Map(
      rows.map((row) => [row.pageId, resolveVerificationStatus(row)]),
    );

    return items.map((item) => {
      const verificationStatus = statusByPageId.get(item.id);
      return verificationStatus ? { ...item, verificationStatus } : item;
    });
  }

  private async getBreadcrumbsForPages(
    pageIds: string[],
  ): Promise<Map<string, BreadcrumbItemDto[]>> {
    // Single recursive CTE to fetch all ancestors for all given page IDs at once.
    // Each row carries originId (the result page it belongs to) for grouping.
    const rows = await this.db
      .withRecursive(
        'pageAncestors(id, slugId, title, icon, parentPageId, originId, depth)',
        (db) =>
          db
            .selectFrom('pages')
            .select((eb) => [
              'id',
              'slugId',
              'title',
              'icon',
              'parentPageId',
              'id as originId',
              eb.lit(0).as('depth'),
            ])
            .where('id', 'in', pageIds)
            .where('deletedAt', 'is', null)
            .unionAll((exp) =>
              exp
                .selectFrom('pages as p')
                .innerJoin('pageAncestors as pa', 'pa.parentPageId', 'p.id')
                .select((eb) => [
                  'p.id',
                  'p.slugId',
                  'p.title',
                  'p.icon',
                  'p.parentPageId',
                  'pa.originId',
                  eb('pa.depth', '+', 1).as('depth'),
                ])
                .where('p.deletedAt', 'is', null),
            ),
      )
      .selectFrom('pageAncestors')
      .select(['id', 'slugId', 'title', 'icon', 'originId'])
      // Exclude the page itself — only keep its ancestors
      .whereRef('id', '!=', 'originId')
      // root first: the farthest ancestor has the greatest depth
      .orderBy('depth', 'desc')
      .execute();

    const map = new Map<string, BreadcrumbItemDto[]>();
    for (const row of rows) {
      const list = map.get(row.originId) ?? [];
      list.push({
        id: row.id,
        slugId: row.slugId,
        title: row.title,
        icon: row.icon,
      });
      map.set(row.originId, list);
    }
    return map;
  }
}
