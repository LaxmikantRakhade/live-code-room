// Starter code for each language, loaded when the language changes.

export const LANGUAGES = [
  { id: "javascript", label: "JavaScript" },
  { id: "python", label: "Python" },
  { id: "c", label: "C" },
  { id: "cpp", label: "C++" },
  { id: "java", label: "Java" },
];

export const TEMPLATES = {
  // The server starts new rooms with the same JavaScript code (STARTER_CODE in server/src/room.js).
  javascript: `console.log("Hello, world!");
`,
  python: `print("Hello, world!")
`,
  c: `#include <stdio.h>

int main() {
    printf("Hello, world!\\n");
    return 0;
}
`,
  cpp: `#include <iostream>
using namespace std;

int main() {
    cout << "Hello, world!" << endl;
    return 0;
}
`,
  java: `public class Main {
    public static void main(String[] args) {
        System.out.println("Hello, world!");
    }
}
`,
};

const normalize = (s) => s.replace(/\r\n/g, "\n").trim();
const STARTERS = new Set(Object.values(TEMPLATES).map(normalize));

/** True when the code is empty or an unmodified template, i.e. safe to replace without asking. */
export const isTemplate = (code) => !normalize(code) || STARTERS.has(normalize(code));
