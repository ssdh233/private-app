export const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** Prefix an absolute path ("/foo") with the deploy base path. */
export const withBasePath = (path: string) => `${basePath}${path}`;
