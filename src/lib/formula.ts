/**
 * Formula columns: a small, safe expression language (no eval).
 *
 *   {Budget} - {Spent}
 *   ROUND({Hours} * {Rate}, 2)
 *   IF({Status} = "Done", 0, {Due date} - TODAY())
 *
 * Column references are stored as {column-id} and shown to people as {Column title}.
 * Values are numbers or text; empty cells are null and count as 0 in arithmetic.
 */

export type FormulaValue = number | string | null;

export class FormulaError extends Error {}

type Token =
  | { t: "num"; v: number }
  | { t: "str"; v: string }
  | { t: "ref"; v: string }
  | { t: "id"; v: string }
  | { t: "op"; v: string };

const OPS = ["<=", ">=", "<>", "!=", "+", "-", "*", "/", "(", ")", ",", "<", ">", "=", "&"];

function tokenize(src: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(c)) {
      const m = /^\d*\.?\d+(?:[eE][+-]?\d+)?|^\d+\.?/.exec(src.slice(i))!;
      out.push({ t: "num", v: Number(m[0]) });
      i += m[0].length;
      continue;
    }
    if (c === '"') {
      const end = src.indexOf('"', i + 1);
      if (end < 0) throw new FormulaError("A piece of text is missing its closing quote.");
      out.push({ t: "str", v: src.slice(i + 1, end) });
      i = end + 1;
      continue;
    }
    if (c === "{") {
      const end = src.indexOf("}", i + 1);
      if (end < 0) throw new FormulaError("A column name is missing its closing }.");
      out.push({ t: "ref", v: src.slice(i + 1, end).trim() });
      i = end + 1;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i))!;
      out.push({ t: "id", v: m[0].toUpperCase() });
      i += m[0].length;
      continue;
    }
    const op = OPS.find((o) => src.startsWith(o, i));
    if (!op) throw new FormulaError(`"${c}" can't be used in a formula.`);
    out.push({ t: "op", v: op });
    i += op.length;
  }
  return out;
}

type Node =
  | { k: "lit"; v: FormulaValue }
  | { k: "ref"; id: string }
  | { k: "neg"; a: Node }
  | { k: "bin"; op: string; a: Node; b: Node }
  | { k: "call"; fn: string; args: Node[] };

const FUNCTIONS: Record<string, [min: number, max: number]> = {
  SUM: [1, 99],
  AVG: [1, 99],
  AVERAGE: [1, 99],
  MIN: [1, 99],
  MAX: [1, 99],
  ROUND: [1, 2],
  ROUNDUP: [1, 2],
  ROUNDDOWN: [1, 2],
  ABS: [1, 1],
  IF: [2, 3],
  AND: [1, 99],
  OR: [1, 99],
  NOT: [1, 1],
  TODAY: [0, 0],
  DAYS: [2, 2],
  CONCAT: [1, 99],
};

/** Parses a formula (with refs in either form) into a tree; throws FormulaError on mistakes. */
export function parseFormula(src: string): Node {
  const tokens = tokenize(src);
  let pos = 0;
  const peek = () => tokens[pos];
  const isOp = (v: string) => peek()?.t === "op" && peek()!.v === v;
  /** Takes the next token, which the caller has checked is an operator. */
  const takeOp = () => String(tokens[pos++].v);
  const expect = (v: string) => {
    if (!isOp(v)) throw new FormulaError(`Expected "${v}".`);
    pos++;
  };

  // comparison < concat (&) < additive < multiplicative < unary < primary
  function comparison(): Node {
    let a = concat();
    while (peek()?.t === "op" && ["=", "<>", "!=", "<", ">", "<=", ">="].includes(String(peek()!.v))) {
      const op = takeOp();
      a = { k: "bin", op, a, b: concat() };
    }
    return a;
  }
  function concat(): Node {
    let a = additive();
    while (isOp("&")) {
      pos++;
      a = { k: "bin", op: "&", a, b: additive() };
    }
    return a;
  }
  function additive(): Node {
    let a = term();
    while (isOp("+") || isOp("-")) {
      const op = takeOp();
      a = { k: "bin", op, a, b: term() };
    }
    return a;
  }
  function term(): Node {
    let a = unary();
    while (isOp("*") || isOp("/")) {
      const op = takeOp();
      a = { k: "bin", op, a, b: unary() };
    }
    return a;
  }
  function unary(): Node {
    if (isOp("-")) {
      pos++;
      return { k: "neg", a: unary() };
    }
    if (isOp("+")) {
      pos++;
      return unary();
    }
    return primary();
  }
  function primary(): Node {
    const tok = peek();
    if (!tok) throw new FormulaError("The formula ends too early.");
    pos++;
    if (tok.t === "num") return { k: "lit", v: tok.v };
    if (tok.t === "str") return { k: "lit", v: tok.v };
    if (tok.t === "ref") return { k: "ref", id: tok.v };
    if (tok.t === "id") {
      if (tok.v === "TRUE") return { k: "lit", v: 1 };
      if (tok.v === "FALSE") return { k: "lit", v: 0 };
      const arity = FUNCTIONS[tok.v];
      if (!arity) throw new FormulaError(`There's no function called ${tok.v}.`);
      expect("(");
      const args: Node[] = [];
      if (!isOp(")")) {
        args.push(comparison());
        while (isOp(",")) {
          pos++;
          args.push(comparison());
        }
      }
      expect(")");
      if (args.length < arity[0] || args.length > arity[1]) {
        throw new FormulaError(`${tok.v} takes ${arity[0] === arity[1] ? arity[0] : `${arity[0]} to ${arity[1]}`} values.`);
      }
      return { k: "call", fn: tok.v, args };
    }
    if (tok.v === "(") {
      const inner = comparison();
      expect(")");
      return inner;
    }
    throw new FormulaError(`Unexpected "${tok.v}".`);
  }

  if (tokens.length === 0) throw new FormulaError("The formula is empty.");
  const tree = comparison();
  if (pos < tokens.length) throw new FormulaError(`Unexpected "${tokens[pos].v}".`);
  return tree;
}

/** Column ids (or titles, before conversion) a formula refers to. */
export function formulaRefs(src: string): string[] {
  try {
    return tokenize(src).flatMap((t) => (t.t === "ref" ? [t.v] : []));
  } catch {
    return [];
  }
}

function num(v: FormulaValue): number {
  if (v === null || v === "") return 0;
  if (typeof v === "number") return v;
  const n = Number(v);
  if (Number.isNaN(n)) throw new FormulaError(`"${v}" isn't a number.`);
  return n;
}

function truthy(v: FormulaValue) {
  return typeof v === "string" ? v !== "" : Boolean(v);
}

const roundTo = (x: number, d: number, mode: "round" | "up" | "down") => {
  const f = 10 ** d;
  const fn = mode === "round" ? Math.round : mode === "up" ? (n: number) => Math.sign(n) * Math.ceil(Math.abs(n)) : (n: number) => Math.sign(n) * Math.floor(Math.abs(n));
  return fn(x * f) / f;
};

/** Days since 1 January 1970 for a YYYY-MM-DD date, so dates can be subtracted. */
export function dayNumber(iso: string) {
  return Math.round(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000);
}

/** Evaluates a parsed formula; `ref` turns a column id into a value. */
export function evaluate(node: Node, ref: (id: string) => FormulaValue, today: string): FormulaValue {
  const ev = (n: Node) => evaluate(n, ref, today);
  switch (node.k) {
    case "lit":
      return node.v;
    case "ref":
      return ref(node.id);
    case "neg":
      return -num(ev(node.a));
    case "bin": {
      const a = ev(node.a);
      const b = ev(node.b);
      switch (node.op) {
        case "+":
          return num(a) + num(b);
        case "-":
          return num(a) - num(b);
        case "*":
          return num(a) * num(b);
        case "/":
          if (num(b) === 0) throw new FormulaError("Division by zero.");
          return num(a) / num(b);
        case "&":
          return `${a ?? ""}${b ?? ""}`;
        default: {
          // Compare as numbers when both sides can be; otherwise as text, ignoring case.
          const bothNum = typeof a !== "string" && typeof b !== "string";
          const x = bothNum ? num(a) : String(a ?? "").toLowerCase();
          const y = bothNum ? num(b) : String(b ?? "").toLowerCase();
          const r =
            node.op === "=" ? x === y
            : node.op === "<>" || node.op === "!=" ? x !== y
            : node.op === "<" ? x < y
            : node.op === ">" ? x > y
            : node.op === "<=" ? x <= y
            : x >= y;
          return r ? 1 : 0;
        }
      }
    }
    case "call": {
      const { fn, args } = node;
      if (fn === "IF") return truthy(ev(args[0])) ? ev(args[1]) : args[2] ? ev(args[2]) : null;
      if (fn === "TODAY") return dayNumber(today);
      const vals = args.map(ev);
      switch (fn) {
        case "SUM":
          return vals.reduce<number>((s, v) => s + num(v), 0);
        case "AVG":
        case "AVERAGE": {
          const present = vals.filter((v) => v !== null && v !== "");
          return present.length ? present.reduce<number>((s, v) => s + num(v), 0) / present.length : null;
        }
        case "MIN":
          return Math.min(...vals.map(num));
        case "MAX":
          return Math.max(...vals.map(num));
        case "ROUND":
          return roundTo(num(vals[0]), num(vals[1] ?? 0), "round");
        case "ROUNDUP":
          return roundTo(num(vals[0]), num(vals[1] ?? 0), "up");
        case "ROUNDDOWN":
          return roundTo(num(vals[0]), num(vals[1] ?? 0), "down");
        case "ABS":
          return Math.abs(num(vals[0]));
        case "AND":
          return vals.every(truthy) ? 1 : 0;
        case "OR":
          return vals.some(truthy) ? 1 : 0;
        case "NOT":
          return truthy(vals[0]) ? 0 : 1;
        case "DAYS":
          return num(vals[0]) - num(vals[1]);
        case "CONCAT":
          return vals.map((v) => v ?? "").join("");
      }
      throw new FormulaError(`There's no function called ${fn}.`);
    }
  }
}

/** Shows a stored formula with column titles: {id} → {Title}. */
export function formulaForPeople(stored: string, columns: { id: string; title: string }[]) {
  return stored.replace(/\{([^}]*)\}/g, (whole, id: string) => {
    const c = columns.find((x) => x.id === id.trim());
    return c ? `{${c.title}}` : whole;
  });
}

/** Stores a formula typed with column titles: {Title} → {id}. Throws if a title doesn't match a column. */
export function formulaForStorage(typed: string, columns: { id: string; title: string }[]) {
  const stored = typed.replace(/\{([^}]*)\}/g, (_whole, name: string) => {
    const key = name.trim().toLowerCase();
    const c = columns.find((x) => x.title.trim().toLowerCase() === key) ?? columns.find((x) => x.id === name.trim());
    if (!c) throw new FormulaError(`There's no column called "${name.trim()}".`);
    return `{${c.id}}`;
  });
  parseFormula(stored);
  return stored;
}
