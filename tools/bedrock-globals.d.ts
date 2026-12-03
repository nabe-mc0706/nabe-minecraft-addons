// Bedrock provides this logger globally, independently of Node.js and browser APIs.
declare const console: {
  warn(...values: unknown[]): void;
};
