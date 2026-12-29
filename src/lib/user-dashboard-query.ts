export function userActivityWhere(userId: string) {
  return {
    profile: { userId },
    reviews: { userId },
    subtitleUploads: { uploadedById: userId },
  };
}

export type DashboardQueryResult<T> = { data: T; error: false } | { data: T; error: true };

export async function loadDashboardSection<T>(query: () => Promise<T>, emptyValue: T): Promise<DashboardQueryResult<T>> {
  try {
    return { data: await query(), error: false };
  } catch {
    return { data: emptyValue, error: true };
  }
}

export async function loadDashboardData<TProfile, TReview, TUpload, TUpdate>(queries: {
  profile: () => Promise<TProfile>;
  reviews: () => Promise<TReview[]>;
  uploads: () => Promise<TUpload[]>;
  updates: () => Promise<TUpdate[]>;
}) {
  const [profile, reviews, uploads, updates] = await Promise.all([
    loadDashboardSection(queries.profile, null),
    loadDashboardSection(queries.reviews, []),
    loadDashboardSection(queries.uploads, []),
    loadDashboardSection(queries.updates, []),
  ]);
  return { profile, reviews, uploads, updates };
}
