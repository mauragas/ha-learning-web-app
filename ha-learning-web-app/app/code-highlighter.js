function escapeCodeHighlighterHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function cloneCodeHighlighterRegex(regex) {
  const flags = regex.flags.includes('g') ? regex.flags : `${regex.flags}g`;
  return new RegExp(regex.source, flags);
}

function escapeRegexLiteral(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
}

function createWordRegex(words, options = {}) {
  const {
    flags = 'g',
    prefix = String.raw`\b(?:`,
    suffix = String.raw`)\b`,
  } = options;
  return new RegExp(`${prefix}${words.map(escapeRegexLiteral).join('|')}${suffix}`, flags);
}

function collectCodeHighlighterMatches(source, patterns) {
  const matches = [];
  patterns.forEach((pattern, priority) => {
    const regex = cloneCodeHighlighterRegex(pattern.regex);
    let match;
    while ((match = regex.exec(source)) !== null) {
      const value = match[0];
      if (!value) {
        regex.lastIndex += 1;
        continue;
      }
      matches.push({
        start: match.index,
        end: match.index + value.length,
        type: pattern.type,
        text: value,
        priority,
      });
    }
  });

  matches.sort((left, right) => {
    if (left.start !== right.start) {
      return left.start - right.start;
    }
    if (left.priority !== right.priority) {
      return left.priority - right.priority;
    }
    return right.end - left.end;
  });

  const selected = [];
  let cursor = 0;
  for (const match of matches) {
    if (match.start < cursor) {
      continue;
    }
    selected.push(match);
    cursor = match.end;
  }
  return selected;
}

(function attachCodeHighlighter(globalScope, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  globalScope.learningAppCodeHighlighter = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, () => {
  const LANGUAGE_ALIASES = {
    'c#': 'csharp',
    cs: 'csharp',
    csharp: 'csharp',
    sh: 'bash',
    shell: 'bash',
    zsh: 'bash',
    bash: 'bash',
    cshtml: 'razor',
    razor: 'razor',
    js: 'javascript',
    jsx: 'javascript',
    javascript: 'javascript',
    ts: 'typescript',
    tsx: 'typescript',
    typescript: 'typescript',
    py: 'python',
    python: 'python',
    json: 'json',
    kql: 'kusto',
    kusto: 'kusto',
    kqlquery: 'kusto',
    sql: 'sql',
    xml: 'xml',
    html: 'xml',
    mermaid: 'mermaid',
    text: 'text',
  };

  const SHARED_PATTERNS = {
    commentLine: /\/\/[^\n]*/gm,
    commentBlock: /\/\*[\s\S]*?\*\//g,
    hexNumber: /\b0x[\da-fA-F]+\b/g,
    number: /\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b/g,
    stringDouble: /"(?:\\.|[^"\\])*"/g,
    stringSingle: /'(?:\\.|[^'\\])*'/g,
  };

  function createNumberTokenPatterns() {
    return [
      {type: 'number', regex: SHARED_PATTERNS.hexNumber},
      {type: 'number', regex: SHARED_PATTERNS.number},
    ];
  }

  const CSHARP_DIRECTIVES = ['if', 'else', 'elif', 'endif', 'define', 'undef', 'pragma', 'warning', 'error', 'line', 'region', 'endregion'];
  const CSHARP_KEYWORDS = ['abstract', 'as', 'async', 'await', 'base', 'bool', 'break', 'byte', 'case', 'catch', 'char', 'checked', 'class', 'const', 'continue', 'decimal', 'default', 'delegate', 'do', 'double', 'else', 'enum', 'event', 'explicit', 'extern', 'false', 'finally', 'fixed', 'float', 'for', 'foreach', 'if', 'implicit', 'in', 'int', 'interface', 'internal', 'is', 'lock', 'long', 'namespace', 'new', 'null', 'object', 'operator', 'out', 'override', 'params', 'private', 'protected', 'public', 'readonly', 'record', 'ref', 'required', 'return', 'sbyte', 'sealed', 'short', 'sizeof', 'stackalloc', 'static', 'string', 'struct', 'switch', 'this', 'throw', 'true', 'try', 'typeof', 'uint', 'ulong', 'unchecked', 'unsafe', 'ushort', 'using', 'var', 'virtual', 'void', 'volatile', 'while', 'with', 'yield'];
  const CSHARP_TYPES = ['Task', 'ValueTask', 'Console', 'List', 'Dictionary', 'HashSet', 'Queue', 'Stack', 'LinkedList', 'IEnumerable', 'IQueryable', 'CancellationToken', 'HttpClient', 'SqlConnection', 'ItemResponse', 'PartitionKey', 'CosmosClient'];
  const BASH_BUILTINS = ['cd', 'pwd', 'echo', 'export', 'source', 'git', 'npm', 'node', 'python3', 'python', 'ls', 'cat', 'grep', 'sed', 'awk', 'find', 'mkdir', 'cp', 'mv', 'rm', 'chmod', 'sudo', 'curl', 'wget', 'apt', 'apt-get', 'snap', 'tar', 'zip', 'unzip'];
  const BASH_KEYWORDS = ['if', 'then', 'else', 'elif', 'fi', 'for', 'in', 'do', 'done', 'case', 'esac', 'while', 'until', 'function', 'select', 'time', 'coproc', 'local', 'export', 'readonly', 'return', 'exit', 'continue', 'break', 'set', 'test'];
  const RAZOR_DIRECTIVES = ['page', 'model', 'using', 'inject', 'inherits', 'layout', 'implements', 'functions', 'section', 'code', 'typeparam', 'attribute', 'addTagHelper', 'removeTagHelper', 'namespace'];
  const JAVASCRIPT_KEYWORDS = ['async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue', 'default', 'delete', 'else', 'export', 'extends', 'false', 'finally', 'for', 'from', 'function', 'if', 'import', 'in', 'let', 'new', 'null', 'of', 'return', 'static', 'switch', 'this', 'throw', 'true', 'try', 'typeof', 'undefined', 'var', 'while', 'yield'];
  const TYPESCRIPT_KEYWORDS = ['abstract', 'as', 'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'constructor', 'continue', 'declare', 'default', 'delete', 'else', 'enum', 'export', 'extends', 'false', 'finally', 'for', 'from', 'function', 'if', 'implements', 'import', 'in', 'infer', 'instanceof', 'interface', 'is', 'let', 'module', 'namespace', 'new', 'null', 'of', 'private', 'protected', 'public', 'readonly', 'return', 'satisfies', 'static', 'string', 'switch', 'this', 'throw', 'true', 'try', 'type', 'typeof', 'undefined', 'var', 'void', 'while', 'yield'];
  const TYPESCRIPT_TYPES = ['Promise', 'Record', 'ReadonlyArray', 'Map', 'Set', 'Error', 'Date', 'Response', 'Request', 'HTMLElement', 'CustomEvent'];
  const PYTHON_KEYWORDS = ['and', 'as', 'assert', 'async', 'await', 'break', 'case', 'class', 'continue', 'def', 'del', 'elif', 'else', 'except', 'False', 'finally', 'for', 'from', 'global', 'if', 'import', 'in', 'is', 'lambda', 'match', 'None', 'nonlocal', 'not', 'or', 'pass', 'raise', 'return', 'True', 'try', 'while', 'with', 'yield'];
  const JSON_LITERALS = ['true', 'false', 'null'];
  const KUSTO_KEYWORDS = ['where', 'project', 'project-away', 'project-rename', 'project-keep', 'summarize', 'count', 'extend', 'distinct', 'join', 'union', 'take', 'top', 'limit', 'order', 'by', 'asc', 'desc', 'let', 'evaluate', 'render', 'parse', 'mv-expand', 'make-series', 'datatable', 'ago', 'between', 'and', 'or', 'not', 'contains', 'startswith', 'endswith', 'has', 'in'];
  const SQL_KEYWORDS = ['select', 'from', 'where', 'and', 'or', 'not', 'join', 'inner', 'left', 'right', 'full', 'outer', 'on', 'group', 'by', 'order', 'asc', 'desc', 'having', 'top', 'limit', 'insert', 'into', 'values', 'update', 'set', 'delete', 'create', 'alter', 'drop', 'table', 'view', 'procedure', 'index', 'union', 'all', 'case', 'when', 'then', 'else', 'end', 'as'];

  const LANGUAGE_PATTERNS = {
    csharp: [
      {type: 'comment', regex: /\/\*[\s\S]*?\*\//g},
      {type: 'comment', regex: /\/\/[^\n]*/gm},
      {type: 'string', regex: /\$?@"(?:[^"]|"")*"/g},
      {type: 'string', regex: /\$?"(?:\\.|[^"\\])*"/g},
      {type: 'string', regex: /'(?:\\.|[^'\\])'/g},
      {type: 'directive', regex: createWordRegex(CSHARP_DIRECTIVES, { flags: 'gm', prefix: String.raw`^\s*#(?:`, suffix: String.raw`)\b[^\n]*` })},
      {
        type: 'keyword',
        regex: createWordRegex(CSHARP_KEYWORDS),
      },
      {
        type: 'type',
        regex: createWordRegex(CSHARP_TYPES),
      },
      {type: 'function', regex: /\b[A-Za-z_]\w*(?=\s*\()/g},
      ...createNumberTokenPatterns(),
    ],
    bash: [
      {type: 'comment', regex: /(^|\s)#.*$/gm},
      {type: 'string', regex: SHARED_PATTERNS.stringSingle},
      {type: 'string', regex: SHARED_PATTERNS.stringDouble},
      {type: 'variable', regex: /\$(?:[A-Za-z_]\w*|\{[^}]+\}|[0-9@*#?$!_-])/g},
      {type: 'builtin', regex: createWordRegex(BASH_BUILTINS)},
      {type: 'operator', regex: /(?:&&|\|\||[|;&])/g},
      {
        type: 'keyword',
        regex: createWordRegex(BASH_KEYWORDS),
      },
      ...createNumberTokenPatterns(),
    ],
    razor: [
      {type: 'comment', regex: /@\*[\s\S]*?\*@/g},
      {type: 'directive', regex: createWordRegex(RAZOR_DIRECTIVES, { prefix: '@(?:', suffix: String.raw`)\b` })},
      {type: 'string', regex: SHARED_PATTERNS.stringDouble},
      {type: 'string', regex: SHARED_PATTERNS.stringSingle},
      {type: 'tag', regex: /<\/?[A-Za-z][A-Za-z0-9-]*(?:\s[^>]*?)?>/g},
      {
        type: 'keyword',
        regex: createWordRegex(CSHARP_KEYWORDS),
      },
      {type: 'function', regex: /\b[A-Za-z_]\w*(?=\s*\()/g},
      ...createNumberTokenPatterns(),
    ],
    javascript: [
      {type: 'comment', regex: SHARED_PATTERNS.commentBlock},
      {type: 'comment', regex: SHARED_PATTERNS.commentLine},
      {type: 'string', regex: /`(?:\\.|[^`\\])*`/g},
      {type: 'string', regex: SHARED_PATTERNS.stringSingle},
      {type: 'string', regex: SHARED_PATTERNS.stringDouble},
      {
        type: 'keyword',
        regex: createWordRegex(JAVASCRIPT_KEYWORDS),
      },
      {type: 'function', regex: /\b[A-Za-z_$][\w$]*(?=\s*\()/g},
      ...createNumberTokenPatterns(),
    ],
    typescript: [
      {type: 'comment', regex: SHARED_PATTERNS.commentBlock},
      {type: 'comment', regex: SHARED_PATTERNS.commentLine},
      {type: 'string', regex: /`(?:\\.|[^`\\])*`/g},
      {type: 'string', regex: SHARED_PATTERNS.stringSingle},
      {type: 'string', regex: SHARED_PATTERNS.stringDouble},
      {
        type: 'keyword',
        regex: createWordRegex(TYPESCRIPT_KEYWORDS),
      },
      {type: 'type', regex: createWordRegex(TYPESCRIPT_TYPES)},
      {type: 'function', regex: /\b[A-Za-z_$][\w$]*(?=\s*\()/g},
      ...createNumberTokenPatterns(),
    ],
    python: [
      {type: 'comment', regex: /#[^\r\n]*/g},
      {type: 'decorator', regex: /^[ \t]*@[_A-Za-z]\w*(?:\.[_A-Za-z]\w*)*/gm},
      {type: 'string', regex: /'''[\s\S]*?'''/g},
      {type: 'string', regex: /"""[\s\S]*?"""/g},
      {type: 'string', regex: SHARED_PATTERNS.stringSingle},
      {type: 'string', regex: SHARED_PATTERNS.stringDouble},
      {
        type: 'keyword',
        regex: createWordRegex(PYTHON_KEYWORDS),
      },
      {type: 'function', regex: /\b[A-Za-z_]\w*(?=\s*\()/g},
      ...createNumberTokenPatterns(),
    ],
    json: [
      {type: 'property', regex: /"(?:\\.|[^"\\])*"(?=\s*:)/g},
      {type: 'string', regex: SHARED_PATTERNS.stringDouble},
      {type: 'boolean', regex: createWordRegex(JSON_LITERALS)},
      ...createNumberTokenPatterns(),
    ],
    kusto: [
      {type: 'comment', regex: /\/\/[^\n]*/gm},
      {type: 'string', regex: SHARED_PATTERNS.stringSingle},
      {type: 'string', regex: SHARED_PATTERNS.stringDouble},
      {
        type: 'keyword',
        regex: createWordRegex(KUSTO_KEYWORDS, { flags: 'gi' }),
      },
      ...createNumberTokenPatterns(),
    ],
    sql: [
      {type: 'comment', regex: /--[^\r\n]*/g},
      {type: 'string', regex: SHARED_PATTERNS.stringSingle},
      {
        type: 'keyword',
        regex: createWordRegex(SQL_KEYWORDS, { flags: 'gi' }),
      },
      ...createNumberTokenPatterns(),
    ],
    xml: [
      {type: 'comment', regex: /<!--[\s\S]*?-->/g},
      {type: 'keyword', regex: /<\/?[A-Za-z][^\s/>]*/g},
      {type: 'property', regex: /\b[A-Za-z_:][-A-Za-z0-9_:.]*(?==)/g},
      {type: 'string', regex: SHARED_PATTERNS.stringDouble},
      {type: 'string', regex: SHARED_PATTERNS.stringSingle},
    ],
    mermaid: [],
    text: [],
  };

  function normalizeLanguage(language) {
    const normalized = String(language || '').trim().toLowerCase();
    if (!normalized) {
      return 'text';
    }
    return LANGUAGE_ALIASES[normalized] || normalized;
  }

  function wrapToken(type, text) {
    return `<span class="token ${type}">${escapeCodeHighlighterHtml(text)}</span>`;
  }

  function highlightCode(source, language) {
    const normalizedLanguage = normalizeLanguage(language);
    const patterns = LANGUAGE_PATTERNS[normalizedLanguage] || LANGUAGE_PATTERNS.text;
    if (!patterns.length) {
      return escapeCodeHighlighterHtml(source);
    }

    const matches = collectCodeHighlighterMatches(source, patterns);
    if (!matches.length) {
      return escapeCodeHighlighterHtml(source);
    }

    let cursor = 0;
    let highlighted = '';
    for (const match of matches) {
      if (match.start > cursor) {
        highlighted += escapeCodeHighlighterHtml(source.slice(cursor, match.start));
      }
      highlighted += wrapToken(match.type, match.text);
      cursor = match.end;
    }
    if (cursor < source.length) {
      highlighted += escapeCodeHighlighterHtml(source.slice(cursor));
    }
    return highlighted;
  }

  return {
    escapeHtml: escapeCodeHighlighterHtml,
    highlightCode,
    normalizeLanguage,
  };
});
