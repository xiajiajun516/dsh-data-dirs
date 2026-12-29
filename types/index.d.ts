export type SupportedDataDirsVersion = 1 | 2 | 3;
export type AreaRoot = 'osHome' | 'dshHome';
export type AreaConsistency = 'default' | 'sqlite-wal';
export type AreaRole = 'config' | 'assets' | 'cache';
export type AreaBackup = 'take' | 'skip';
export type AreaLabel = string | Readonly<Record<string, string>>;

export interface ValidationIssue {
  readonly code: string;
  readonly field: string;
  readonly path: string;
  readonly message: string;
}

export interface ValidationDiagnostic extends ValidationIssue {
  readonly severity: 'error' | 'warning';
  readonly packageName: string;
}

export interface ValidationResult {
  readonly ok: boolean;
  readonly protocolVersion: number;
  readonly areas: number;
  readonly areasTruncated: number;
  readonly errors: readonly ValidationIssue[];
  readonly warnings: readonly ValidationIssue[];
  readonly diagnostics: readonly ValidationDiagnostic[];
}

export interface ValidateDshObjectOptions {
  readonly packageName?: string;
  /** When true, warnings also cause `ValidationResult.ok` to be `false` (matching CLI `--strict`). */
  readonly strict?: boolean;
}

export declare const SUPPORTED_DATA_DIRS_VERSIONS: readonly SupportedDataDirsVersion[];
export declare const MAX_DECLARED_AREAS_PER_PACKAGE: number;
export declare const MAX_DECLARED_NESTING_DEPTH: number;
export declare const KNOWN_DECLARED_AREA_KEYS: ReadonlySet<string>;
export declare const FORBIDDEN_DSH_HOME_PATHS: readonly string[];

export declare function isSupportedDataDirsVersion(version: unknown): version is SupportedDataDirsVersion;
export declare function isForbiddenDshHomeRel(relPath: string): boolean;
export declare function normalizeDeclaredRel(value: unknown): string | null;
export declare function normalizeAreaId(value: unknown): string | null;
export declare function normalizeAreaLabel(value: unknown): AreaLabel | undefined;
export declare function normalizeResolveFrom(value: unknown): string | null;
export declare function hasUnsupportedGlobSyntax(pattern: string): boolean;
export declare function isValidFromSettingKey(value: unknown): boolean;
export declare function validateDshObject(dsh: unknown, options?: ValidateDshObjectOptions): ValidationResult;
export declare function validateManifest(manifest: unknown, options?: ValidateDshObjectOptions): ValidationResult;
