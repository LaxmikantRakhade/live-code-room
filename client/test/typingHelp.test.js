import assert from "node:assert/strict";
import { test } from "node:test";
import { closestWord, correctWord, findProblems, isNewName, namesInCode, swappedLetters, wordInMessage } from "../src/typingHelp.js";

const errors = (text) => text.split("\n").map((t) => ({ type: "error", text: t }));

test("corrects swapped letters in known words only", () => {
  assert.equal(swappedLetters("retrun", "javascript"), "return");
  assert.equal(swappedLetters("fucntion", "javascript"), "function");
  assert.equal(swappedLetters("pritn", "python"), "print");
  assert.equal(swappedLetters("lenght", "java"), "length");
  for (const word of ["return", "form", "i", "result", "count", "prints", "nums"]) assert.equal(swappedLetters(word, "javascript"), null, word);
});

test("finds the closest known word or name used in the code", () => {
  assert.equal(closestWord("consle", "javascript", ""), "console");
  assert.equal(closestWord("Sytem", "java", ""), "System");
  assert.equal(closestWord("targte", "python", "target = 1\nprint(target)"), "target");
  assert.equal(closestWord("zebra", "python", ""), null);
});

test("reads GCC errors, including curly quotes", () => {
  const [p] = findProblems("c", errors("main.c: In function ‘main’:\nmain.c:2:13: error: implicit declaration of function ‘prinft’; did you mean ‘printf’? [-Wimplicit]\n    2 | int main(){"));
  assert.deepEqual([p.line, p.column, p.suggestion, wordInMessage(p.message)], [2, 13, "printf", "prinft"]);
});

test("reads a Clang suggestion from the following note", () => {
  const [p] = findProblems("cpp", errors("main.cpp:3:5: error: use of undeclared identifier 'cuot'\nmain.cpp:3:5: note: did you mean 'cout'?"));
  assert.equal(p.suggestion, "cout");
});

test("reads Python, JavaScript and Java errors", () => {
  const [py] = findProblems("python", errors('Traceback (most recent call last):\n  File "/tmp/x/main.py", line 4, in <module>\n    pritn(1)\n    ^^^^^\nNameError: name \'pritn\' is not defined. Did you mean: \'print\'?'));
  assert.deepEqual([py.line, py.suggestion], [4, "print"]);
  const [js] = findProblems("javascript", errors("/tmp/x/main.js:2\nconsle.log(x);\n^\n\nReferenceError: consle is not defined\n    at Object.<anonymous> (/tmp/x/main.js:2:1)"));
  assert.deepEqual([js.line, js.column, wordInMessage(js.message)], [2, 1, "consle"]);
  const [java] = findProblems("java", errors("Main.java:3: error: package Sytem does not exist\n    Sytem.out.println(1);\n         ^\n1 error"));
  assert.deepEqual([java.line, java.column, wordInMessage(java.message)], [3, 10, "Sytem"]);
  assert.deepEqual(findProblems("python", errors("just some text")), []);
});

test("corrects a missing or doubled letter, but not real words or ambiguous ones", () => {
  assert.equal(correctWord("funtion", "javascript"), "function");
  assert.equal(correctWord("whille", "python"), "while");
  assert.equal(correctWord("retun", "java"), "return");
  assert.equal(correctWord("prnt", "python"), "print");
  for (const word of ["prints", "counts", "sting", "pint", "cont", "values", "arr", "node", "left", "result"]) assert.equal(correctWord(word, "javascript"), null, word);
});

test("knows when a word is a new name", () => {
  assert.equal(isNewName("const "), true);
  assert.equal(isNewName("def "), true);
  assert.equal(isNewName("  "), false);
  assert.equal(isNewName("return "), false);
});

test("lists names from the code, without strings, comments and the word being typed", () => {
  const code = 'const total = 1; // hidden\nfunction addAll(items) { return items.price + total; }\nlog("secret"); tot';
  const names = (options) => Object.fromEntries(namesInCode(code, "javascript", options).map((n) => [n.name, n.kind]));
  assert.deepEqual(names({ typing: "tot" }), { total: "variable", addAll: "function", items: "variable", log: "function" });
  assert.deepEqual(names({ members: true }), { price: "variable" });
});
