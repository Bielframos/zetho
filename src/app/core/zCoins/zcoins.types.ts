export type ZCoinReason =
  | 'daily_login'
  | 'engaged'
  | 'finished_game'
  | 'playing_game'
  | 'add_game_to_library'
  | 'create_list'
  | 'add_game_to_list';

/** Motivos que o aplicativo ainda pode pedir; o resto é pago pelo servidor. */
export type ZCoinClientReason = Extract<
  ZCoinReason,
  'daily_login' | 'create_list' | 'add_game_to_list' | 'engaged'
>;

export interface ZCoinTransactionResponse {
  userId: string;
  type: 'input' | 'output';
  reason: string;
  amount: number;
  balance: number;
  credited?: boolean;
}

export interface ZCoinRewardPreview {
  amount: number;
  reason: ZCoinReason;
  label: string;
}

export type ZCoinEarningCategory = 'activity' | 'bonus' | 'badge';

/** Regra de "Como ganhar", vinda da API (mesma fonte que paga). */
export interface ZCoinEarningRule {
  reason: string;
  category: ZCoinEarningCategory;
  title: string;
  description: string;
  amount: number;
  limit: string;
  countsForRanking: boolean;
}

export interface ZCoinStatementItem {
  id: string;
  amount: number;
  type: 'input' | 'output';
  reason: string;
  label: string;
  createdAt: string;
}

export interface ZCoinStatementPage {
  items: ZCoinStatementItem[];
  nextCursor: string | null;
}
