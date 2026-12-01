import { Injectable } from '@angular/core';
import { environment } from '../../../environments/environment';
import type {
  NewsDetail,
  NewsListResponse,
  NewsPopularTagsResponse,
} from './news.types';

@Injectable({ providedIn: 'root' })
export class NewsService {
  async list(
    params: {
      page?: number;
      pageSize?: number;
      gameId?: string;
      tag?: string;
    } = {},
  ) {
    const url = new URL('noticias', environment.zethoApiEndpoint);
    if (params.page) url.searchParams.set('page', String(params.page));
    if (params.pageSize)
      url.searchParams.set('pageSize', String(params.pageSize));
    if (params.gameId) url.searchParams.set('gameId', params.gameId);
    if (params.tag) url.searchParams.set('tag', params.tag);
    const response = await fetch(url);
    if (!response.ok) throw new Error(`API error: ${response.status}`);
    return (await response.json()) as NewsListResponse;
  }

  /** Tags em alta nas notícias recentes. */
  async popularTags(limit = 12) {
    const url = new URL('noticias/tags/populares', environment.zethoApiEndpoint);
    url.searchParams.set('limit', String(limit));
    const response = await fetch(url);
    if (!response.ok) throw new Error(`API error: ${response.status}`);
    return (await response.json()) as NewsPopularTagsResponse;
  }

  async findBySlug(slug: string) {
    const response = await fetch(
      new URL(
        `noticias/${encodeURIComponent(slug)}`,
        environment.zethoApiEndpoint,
      ),
    );
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`API error: ${response.status}`);
    return (await response.json()) as NewsDetail;
  }
}
