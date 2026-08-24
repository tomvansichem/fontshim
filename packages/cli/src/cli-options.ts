export interface CliOptions {
  cssDir?: string;
  category?: string;
  /** True when --category came from the command line, not from commander's own default. */
  categoryExplicit: boolean;
  outputFile?: string;
  staticDir?: string;
  proof: boolean;
  interactive: boolean;
}
