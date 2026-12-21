// Words, members and snippets offered as suggestions, and used to recognise typing mistakes.

const words = (text) => text.trim().split(/\s+/);

export const LANGUAGE_WORDS = {
  javascript: {
    keywords: words(`async await break case catch class const continue default delete do else extends false finally for from function if import in instanceof
      let new null of return static super switch this throw true try typeof undefined var void while yield`),
    builtins: words(`Array Boolean Date Error Infinity JSON Map Math NaN Number Object Promise RegExp Set String Symbol WeakMap console isNaN parseFloat parseInt process
      require setTimeout setInterval clearTimeout`),
    members: {
      console: words("log error warn table time timeEnd"),
      Math: words("abs ceil floor max min pow random round sqrt trunc log2 PI"),
      JSON: words("parse stringify"),
      Object: words("keys values entries assign freeze fromEntries"),
      Array: words("from isArray of"),
      Number: words("isInteger isFinite MAX_SAFE_INTEGER MIN_SAFE_INTEGER parseFloat"),
      "*": words(`length push pop shift unshift slice splice sort reverse map filter reduce forEach find findIndex some every includes indexOf join split
        concat fill flat keys values entries has get set add delete clear size charAt charCodeAt toLowerCase toUpperCase trim replace replaceAll
        startsWith endsWith padStart repeat substring toString toFixed then catch finally`),
    },
    snippets: {
      for: ["for loop", "for (let ${1:i} = 0; $1 < ${2:n}; $1++) {\n\t$0\n}"],
      forof: ["for...of loop", "for (const ${1:item} of ${2:items}) {\n\t$0\n}"],
      fn: ["function", "function ${1:name}(${2:args}) {\n\t$0\n}"],
      if: ["if block", "if (${1:condition}) {\n\t$0\n}"],
      while: ["while loop", "while (${1:condition}) {\n\t$0\n}"],
      log: ["console.log", "console.log($0);"],
      input: ["read all input", 'const lines = require("fs").readFileSync(0, "utf8").trim().split("\\n");\n$0'],
    },
  },
  python: {
    keywords: words(`False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda
      nonlocal not or pass raise return try while with yield`),
    builtins: words(`abs all any bin bool chr dict divmod enumerate filter float format input int isinstance len list map max min next open ord pow print range
      reversed round self set sorted str sum super tuple type zip collections defaultdict Counter deque heapq itertools math functools
      ValueError KeyError IndexError Exception`),
    members: {
      math: words("ceil floor sqrt gcd inf pi log log2 pow factorial comb"),
      heapq: words("heappush heappop heapify heapreplace nlargest nsmallest"),
      collections: words("Counter defaultdict deque OrderedDict"),
      itertools: words("accumulate chain combinations permutations product groupby"),
      "*": words(`append appendleft pop popleft extend insert remove sort reverse index count copy clear keys values items get setdefault update add discard union
        intersection split join strip lstrip rstrip replace lower upper startswith endswith find format isdigit isalpha isalnum most_common`),
    },
    snippets: {
      for: ["for loop", "for ${1:i} in range(${2:n}):\n\t$0"],
      def: ["function", "def ${1:name}(${2:args}):\n\t$0"],
      if: ["if block", "if ${1:condition}:\n\t$0"],
      while: ["while loop", "while ${1:condition}:\n\t$0"],
      class: ["class", "class ${1:Name}:\n\tdef __init__(self${2:}):\n\t\t$0"],
      main: ["main guard", 'if __name__ == "__main__":\n\t$0'],
      ints: ["read integers", "${1:nums} = list(map(int, input().split()))\n$0"],
    },
  },
  c: {
    keywords: words(`break case char const continue default do double else enum extern float for goto if include inline int long register return short signed sizeof
      static struct switch typedef union unsigned void volatile while`),
    builtins: words(`NULL printf scanf puts gets fgets getchar putchar malloc calloc realloc free memset memcpy strlen strcpy strcmp strcat strtok atoi abs qsort
      sqrt pow INT_MAX INT_MIN bool true false main stdin stdout FILE size_t`),
    members: { "*": [] },
    snippets: {
      for: ["for loop", "for (int ${1:i} = 0; $1 < ${2:n}; $1++) {\n\t$0\n}"],
      if: ["if block", "if (${1:condition}) {\n\t$0\n}"],
      while: ["while loop", "while (${1:condition}) {\n\t$0\n}"],
      main: ["main program", "#include <stdio.h>\n\nint main() {\n\t$0\n\treturn 0;\n}"],
      scan: ["read an integer", 'int ${1:n};\nscanf("%d", &$1);\n$0'],
    },
  },
  cpp: {
    keywords: words(`auto bool break case catch char class const constexpr continue default delete do double else enum explicit false float for friend if include inline
      int long namespace new nullptr operator private protected public return short signed sizeof static struct switch template this throw true
      try typedef typename union unsigned using virtual void while`),
    builtins: words(`cin cout cerr endl std string vector map set unordered_map unordered_set multiset pair queue priority_queue stack deque sort reverse max min swap
      abs push_back make_pair greater less accumulate lower_bound upper_bound next_permutation getline to_string stoi INT_MAX INT_MIN LLONG_MAX
      printf scanf main`),
    members: {
      "*": words(`push_back pop_back emplace_back begin end rbegin rend size empty clear insert erase find count front back push pop top resize reserve assign
        substr length append first second at c_str emplace`),
    },
    snippets: {
      for: ["for loop", "for (int ${1:i} = 0; $1 < ${2:n}; $1++) {\n\t$0\n}"],
      foreach: ["range-based for", "for (auto& ${1:x} : ${2:items}) {\n\t$0\n}"],
      if: ["if block", "if (${1:condition}) {\n\t$0\n}"],
      while: ["while loop", "while (${1:condition}) {\n\t$0\n}"],
      main: ["main program", "#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n\t$0\n\treturn 0;\n}"],
    },
  },
  java: {
    keywords: words(`abstract boolean break byte case catch char class continue default do double else enum extends false final finally float for if implements import
      instanceof int interface long new null package private protected public return short static super switch this throw throws true try var void while`),
    builtins: words(`Arrays ArrayList Boolean Character Collections Comparator Deque ArrayDeque Double Exception HashMap HashSet Integer Iterator LinkedList List Long
      Map Math Object PriorityQueue Queue Scanner Set Stack String StringBuilder System TreeMap TreeSet main args Override`),
    members: {
      System: words("out in err currentTimeMillis nanoTime arraycopy exit"),
      out: words("println print printf"),
      Math: words("abs ceil floor max min pow random round sqrt"),
      Arrays: words("asList copyOf copyOfRange equals fill sort stream toString deepToString"),
      Collections: words("sort reverse max min swap emptyList reverseOrder"),
      Integer: words("MAX_VALUE MIN_VALUE parseInt valueOf toString compare toBinaryString bitCount"),
      "*": words(`length size isEmpty get put add remove contains containsKey getOrDefault putIfAbsent keySet values entrySet getKey getValue charAt substring indexOf
        equals compareTo split trim toCharArray toLowerCase toUpperCase append reverse toString insert push pop peek poll offer addFirst addLast
        pollFirst pollLast nextInt nextLine hasNext next forEach stream`),
    },
    snippets: {
      for: ["for loop", "for (int ${1:i} = 0; $1 < ${2:n}; $1++) {\n\t$0\n}"],
      foreach: ["for-each loop", "for (${1:int} ${2:x} : ${3:items}) {\n\t$0\n}"],
      if: ["if block", "if (${1:condition}) {\n\t$0\n}"],
      while: ["while loop", "while (${1:condition}) {\n\t$0\n}"],
      main: ["main method", "public static void main(String[] args) {\n\t$0\n}"],
      sout: ["System.out.println", "System.out.println($0);"],
    },
  },
};

const correctable = Object.fromEntries(Object.entries(LANGUAGE_WORDS).map(([id, l]) => [id, [...l.keywords, ...l.builtins]]));
/** Keywords and built-in names, without the many short member names. */
export const correctableWords = (language) => correctable[language] || [];

const known = Object.fromEntries(
  Object.entries(LANGUAGE_WORDS).map(([id, l]) => [id, new Set([...l.keywords, ...l.builtins, ...Object.values(l.members).flat()])]),
);
export const knownWords = (language) => known[language] || new Set();
