export interface ClubGame {
  $id: string;
  name: string;
  slug: string;
  coverUrl: string | null;
  heroUrl: string | null;
  releaseYear: string | null;
  developer: string | null;
  genre: string | null;
}

export interface ClubMember {
  profileId: string;
  gamertag: string;
  avatarUrl: string | null;
  joinedAt: string;
}

export interface ClubSuggestion {
  game: ClubGame;
  suggestedBy: string | null;
  suggestedAt: string;
  votes: number;
}

export interface ClubPoll {
  targetCycle: string;
  opensAt: string;
  closesAt: string;
  status: 'upcoming' | 'open' | 'closed';
  suggestions: ClubSuggestion[];
  myVoteGameId: string | null;
  winner: ClubGame | null;
}

export interface GameClub {
  cycle: string;
  startsAt: string;
  endsAt: string;
  game: ClubGame | null;
  members: ClubMember[];
  joined: boolean;
  poll: ClubPoll;
}

export type ClubAction =
  | { kind: 'join' | 'leave' }
  | { kind: 'suggest' | 'vote'; gameId: string }
  | { kind: 'unvote' };
