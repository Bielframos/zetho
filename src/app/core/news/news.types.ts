export interface NewsAuthor {
  name: string;
  slug?: string | null;
  /**
   * Autoria automatizada (assistente editorial de IA). Usado para exibir a
   * divulgação junto ao byline e para montar o JSON-LD coerente com ela.
   */
  isAutomated?: boolean;
}

export interface NewsSummary {
  contentType?: 'news' | 'editorial_list';
  $id: string;
  $createdAt: string;
  $updatedAt: string;
  title: string;
  subtitle: string | null;
  slug: string;
  tags: string[];
  author: NewsAuthor | null;
}

export interface NewsDetail extends NewsSummary {
  mainImage?: {
    url?: string;
    alt?: string;
    credit?: string;
    sourceUrl?: string;
  } | null;
  body: string;
  originalSourceUrl: string | null;
  relatedGames: Array<{
    id: string;
    name: string;
    slug: string;
    coverUrl: string | null;
  }>;
}

export interface NewsListResponse {
  items: NewsSummary[];
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
}

export interface NewsPopularTagsResponse {
  items: Array<{ tag: string; count: number }>;
  limit: number;
}

/** Tag como aparece na URL de filtro: `/noticias?tag=…`. */
export const NEWS_TAG_QUERY_PARAM = 'tag';
