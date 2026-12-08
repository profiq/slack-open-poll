/**
 * Utility functions for parsing poll commands with robust quote handling
 */

/**
 * Double-quote characters that Slack clients, OS autocorrect ("smart quotes")
 * or non-English keyboards may produce instead of the ASCII `"`.
 */
export const DOUBLE_QUOTES = [
  '"', // ASCII quotation mark
  '\u201C', // “ left double quotation mark (iOS/macOS smart quotes)
  '\u201D', // ” right double quotation mark
  '\u201E', // „ double low-9 quotation mark (Czech, German, Polish, ...)
  '\u201F', // ‟ double high-reversed-9 quotation mark
  '\u00AB', // « left-pointing double angle quotation mark
  '\u00BB', // » right-pointing double angle quotation mark
  '\u2033', // ″ double prime
  '\u301D', // 〝 reversed double prime quotation mark
  '\u301E', // 〞 double prime quotation mark
  '\u301F', // 〟 low double prime quotation mark
  '\uFF02', // ＂ fullwidth quotation mark
] as const;

/**
 * Single-quote characters accepted around the question.
 */
export const SINGLE_QUOTES = [
  "'", // ASCII apostrophe
  '\u2018', // ‘ left single quotation mark
  '\u2019', // ’ right single quotation mark
  '\u201A', // ‚ single low-9 quotation mark
  '\u201B', // ‛ single high-reversed-9 quotation mark
  '\u2039', // ‹ single left-pointing angle quotation mark
  '\u203A', // › single right-pointing angle quotation mark
] as const;

/**
 * All characters that can open (or close) the quoted question
 */
export const OPENING_QUOTES: readonly string[] = [...DOUBLE_QUOTES, ...SINGLE_QUOTES];

/**
 * Quote characters that may close a question opened with the given quote.
 * Clients mix styles freely (e.g. `„question“`, `“question"`, `«question»`),
 * so any quote of the same family (double/single) is accepted as the closing one.
 */
function closingQuotesFor(openingQuote: string): readonly string[] {
  if ((DOUBLE_QUOTES as readonly string[]).includes(openingQuote)) return DOUBLE_QUOTES;
  if ((SINGLE_QUOTES as readonly string[]).includes(openingQuote)) return SINGLE_QUOTES;
  return [openingQuote];
}

/**
 * Find the first occurrence of any opening quote character
 */
export function findFirstQuote(text: string): { index: number; char: string } | null {
  for (let i = 0; i < text.length; i++) {
    if (OPENING_QUOTES.includes(text[i])) {
      return { index: i, char: text[i] };
    }
  }

  return null;
}

/**
 * Find the matching closing quote for an opening quote
 */
export function findMatchingClosingQuote(
  text: string,
  startIndex: number,
  openingQuote: string
): { index: number; char: string } | null {
  const possibleClosingQuotes = closingQuotesFor(openingQuote);

  for (let i = startIndex + 1; i < text.length; i++) {
    if (possibleClosingQuotes.includes(text[i])) {
      return { index: i, char: text[i] };
    }
  }

  return null;
}

/**
 * Extract quoted text from a string, handling various quote types
 */
export function extractQuotedText(text: string): {
  question: string;
  beforeQuote: string;
  afterQuote: string;
  quotedSection: string;
} | null {
  const firstQuote = findFirstQuote(text);
  if (!firstQuote) {
    return null;
  }

  const closingQuote = findMatchingClosingQuote(text, firstQuote.index, firstQuote.char);
  if (!closingQuote) {
    return null;
  }

  const beforeQuote = text.slice(0, firstQuote.index).trim();
  const question = text.slice(firstQuote.index + 1, closingQuote.index);
  const afterQuote = text.slice(closingQuote.index + 1).trim();
  const quotedSection = text.slice(firstQuote.index, closingQuote.index + 1);

  return {
    question,
    beforeQuote,
    afterQuote,
    quotedSection,
  };
}

/**
 * Parse command flags from the keyword part of the command
 */
export function parseFlags(keywordPart: string): {
  isMultiple: boolean;
  isCustom: boolean;
  isAnonymous: boolean;
  maxVotes: number;
} {
  const lowerKeywords = keywordPart.toLowerCase();

  let isMultiple = lowerKeywords.includes('multiple');
  const isCustom = lowerKeywords.includes('custom') || lowerKeywords.includes('-c');
  const isAnonymous = lowerKeywords.includes('anonymous') || lowerKeywords.includes('-a');

  // Parse max votes limit
  const maxVotesMatch = keywordPart.match(/limit\s+(\d{1,2})/i);
  let maxVotes = 1;

  if (maxVotesMatch) {
    const parsedInt = parseInt(maxVotesMatch[1], 10);
    if (parsedInt >= 2 && parsedInt <= 10) {
      maxVotes = parsedInt;
    } else {
      throw new Error('Invalid limit. Please provide a number between 2 and 10.');
    }
    isMultiple = true;
  } else {
    maxVotes = isMultiple ? 10 : 1;
  }

  return {
    isMultiple,
    isCustom,
    isAnonymous,
    maxVotes,
  };
}

/**
 * Parse options from the options part of the command
 */
export function parseOptions(optionsText: string): {
  options: string[];
  flags: string[];
} {
  const [optionsPart, ...flagsFull] = optionsText.split('--');
  const options = optionsPart
    .split(',')
    .map((o) => o.trim())
    .filter((o) => o.length > 0);

  const flags = flagsFull.map((f) => f.trim());

  return { options, flags };
}

/**
 * Validate parsed command data
 */
export function validateParsedCommand(data: { question: string; options: string[] }): {
  isValid: boolean;
  error?: string;
} {
  if (!data.question || data.question.trim().length === 0) {
    return { isValid: false, error: 'Question cannot be empty. Please provide a question in quotes.' };
  }

  if (data.options.length < 2) {
    return { isValid: false, error: `At least 2 options are required. You provided ${data.options.length} option(s).` };
  }

  if (data.options.length > 10) {
    return { isValid: false, error: `Maximum 10 options allowed. You provided ${data.options.length} options.` };
  }

  return { isValid: true };
}

/**
 * Get detailed error message for parsing failures
 */
export function getParsingErrorMessage(text: string): string {
  const firstQuote = findFirstQuote(text);

  if (!firstQuote) {
    return 'No question found. Please enclose your question in quotes (e.g., "Your question?").';
  }

  const closingQuote = findMatchingClosingQuote(text, firstQuote.index, firstQuote.char);
  if (!closingQuote) {
    return `Missing closing quote for your question. Found opening quote "${firstQuote.char}" but no matching closing quote.`;
  }

  const question = text.slice(firstQuote.index + 1, closingQuote.index);
  if (!question.trim()) {
    return 'Question cannot be empty. Please provide a question between the quotes.';
  }

  const afterQuote = text.slice(closingQuote.index + 1).trim();
  if (!afterQuote) {
    return 'No options found. Please provide at least 2 options after your question.';
  }

  const options = afterQuote
    .split(',')
    .map((o) => o.trim())
    .filter((o) => o.length > 0);
  if (options.length < 2) {
    return `At least 2 options are required. You provided ${options.length} option(s).`;
  }

  if (options.length > 10) {
    return `Maximum 10 options allowed. You provided ${options.length} options.`;
  }

  return 'Unknown parsing error. Please check your command format.';
}
