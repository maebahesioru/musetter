import type { SqlValue } from "sql.js";

import type { Tables } from "./tables";

export type Row = Record<string, SqlValue>;
interface Missing<Name> {
  "no such column": Name;
}
type Unresolved<E extends string> = E extends Lowercase<string> ? Missing<E> : SqlValue;

type Trim<S extends string> = S extends ` ${infer T}`
  ? Trim<T>
  : S extends `${infer T} `
    ? Trim<T>
    : S;
type Clean<S extends string> = S extends `${infer A}\n${infer B}`
  ? Clean<`${A} ${B}`>
  : S extends `${infer A}  ${infer B}`
    ? Clean<`${A} ${B}`>
    : Trim<S>;
type First<S extends string> = S extends `${infer W} ${string}` ? W : S;
type Last<S extends string, By extends string = " "> = S extends `${string}${By}${infer R}`
  ? Last<R, By>
  : S;

type Dense<S extends string> = S extends `${infer A} + ${infer B}` ? Dense<`${A}+${B}`> : S;
type Compact<S extends string> = S extends `${string}${" " | ","}${string}` ? "<value>" : `<${S}>`;
type Tag<T> = [T] extends [number | null]
  ? "<number?>"
  : [T] extends [string | null]
    ? "<string?>"
    : "<value>";
type Call<Name extends string, Inside extends string> = Name extends "COUNT" | "EXISTS"
  ? "<number>"
  : Name extends "SUM" | "ABS" | "LENGTH"
    ? "<number?>"
    : Name extends "DATE" | "DATETIME" | "STRFTIME" | "LOWER" | "UPPER" | "GROUP_CONCAT"
      ? "<string?>"
      : Name extends "CAST"
        ? Inside extends `${string} AS INTEGER`
          ? "<number?>"
          : "<value>"
        : Name extends "COALESCE" | "NULLIF" | "MAX" | "MIN"
          ? Items<Inside> extends [infer A extends string, infer B extends string]
            ? Compact<Name extends "MAX" | "MIN" ? `${Dense<A>}&${Dense<B>}` : `${Name}:${A};${B}`>
            : Compact<`${Name}:${Inside}`>
          : Inside extends `SELECT ${infer Of} FROM ${infer From}`
            ? Of extends "COUNT<number>"
              ? "<number>"
              : Tag<Value<Of, Sources<From>> | null>
            : "<value>";
type Group<S extends string, Before extends string = ""> = S extends `${infer A}(${infer B}`
  ? B extends `${string}(${string}`
    ? Group<B, `${Before}${A}(`>
    : [`${Before}${A}`, B]
  : never;
type Reduce<S extends string> = S extends `${infer A})${infer R}`
  ? Group<A> extends [infer Before extends string, infer Inside extends string]
    ? `${Before}${Call<Uppercase<Last<Last<Last<Trim<Before>>, ",">, "(">>, Inside>}${R}`
    : S
  : S;
type Flat<S extends string> =
  Reduce<S> extends infer R extends string ? (R extends S ? S : Flat<R>) : never;
type Split<S extends string> = S extends `${infer A} FROM ${infer R}`
  ? Flat<A> extends infer L extends string
    ? L extends `${string}(${string}`
      ? Reduce<S> extends infer N extends string
        ? N extends S
          ? null
          : Split<N>
        : never
      : [L, R]
    : never
  : [Flat<S>, ""];

type Clause = "WHERE" | "GROUP" | "ORDER" | "LIMIT" | "HAVING" | "RETURNING";
type Keyword = "ON" | "LEFT" | "INNER" | "CROSS" | "USING" | "SET";
type Nullable<T> = { [K in keyof T]: T[K] | null };
type Table<Name extends string, Left> = Name extends keyof Tables
  ? Left extends true
    ? Nullable<Tables[Name]>
    : Tables[Name]
  : Row;
type Source<S extends string, Left> = S extends `${infer A} AS ${infer B}`
  ? Source<`${A} ${B}`, Left>
  : S extends `${infer Name} ${infer R}`
    ? { [As in First<R> extends Keyword ? Name : First<R>]: Table<Name, Left> }
    : { [As in S]: Table<S, Left> };
type Joined<S extends string, Left = false> = S extends `${infer A} JOIN ${infer R}`
  ? Source<A, Left> & Joined<R, A extends `${string} LEFT${"" | " OUTER"}` ? true : false>
  : Source<S, Left>;
type Sources<S extends string> = S extends `${infer A} ${Clause} ${string}`
  ? Sources<A>
  : Joined<S>;

type Items<S extends string, Done extends string[] = []> = S extends `${infer A},${infer R}`
  ? Items<R, [...Done, Trim<A>]>
  : [...Done, Trim<S>];
type NameOf<I extends string> = I extends `${string} ${string}` ? Last<I> : Last<I, ".">;
type ExpressionOf<I extends string> = I extends `${infer E} ${"AS" | "as"} ${Last<I>}`
  ? E
  : I extends `${infer E} ${Last<I>}`
    ? E
    : I;
type Column<From, C extends string> = {
  [A in keyof From]: C extends keyof From[A] ? From[A][C] : never;
}[keyof From];
type Operator = " " | "'" | "<" | ">" | "|" | "+" | "-" | "*" | "/" | "=" | "?";
type Value<E extends string, From> = E extends "NULL"
  ? null
  : E extends `${number}` | `${Uppercase<string>}<number>`
    ? number
    : E extends `'${infer L}'`
      ? L extends `${string}'${string}`
        ? string
        : L
      : E extends `CASE ${infer Branches} END`
        ? Case<Branches, From>
        : E extends `${string}${Operator}${string}`
          ? E extends `${infer Name}<${infer T}>`
            ? Name extends `${string}${Operator}${string}`
              ? SqlValue
              : Tagged<T, From>
            : SqlValue
          : E extends `${infer A}.${infer C}`
            ? A extends keyof From
              ? C extends keyof From[A]
                ? From[A][C]
                : Unresolved<E>
              : SqlValue
            : [Column<From, E>] extends [never]
              ? Unresolved<E>
              : Column<From, E>;
type Case<S extends string, From> = S extends `${string} THEN ${infer V} WHEN ${infer R}`
  ? Value<V, From> | Case<R, From>
  : S extends `${string} THEN ${infer V} ELSE ${infer W}`
    ? Value<V, From> | Value<W, From>
    : S extends `${string} THEN ${infer V}`
      ? Value<V, From> | null
      : SqlValue;
type Added<T> = T extends null ? null : T extends number ? number : SqlValue;
type Total<S extends string, From> = S extends `${infer A}+${infer B}`
  ? Added<Value<A, From> | Total<B, From>>
  : Value<S, From>;
type Tagged<T extends string, From> = T extends "number?"
  ? number | null
  : T extends "string?"
    ? string | null
    : T extends `COALESCE:${infer A};${infer B}`
      ? NonNullable<Value<A, From>> | Value<B, From>
      : T extends `NULLIF:${infer A};${string}`
        ? Value<A, From> | null
        : T extends `${"MAX" | "MIN"}:${infer A}`
          ? Value<A, From> | null
          : T extends `${infer A}&${infer B}`
            ? Total<A, From> | Total<B, From>
            : SqlValue;
type Fields<I extends string, From> = I extends "*"
  ? { [A in keyof From]: From[A] }[keyof From]
  : I extends `${infer A}.*`
    ? A extends keyof From
      ? From[A]
      : Row
    : string extends NameOf<I>
      ? Row
      : { [K in NameOf<I>]: Value<ExpressionOf<I>, From> };
type Merge<L extends string[], From, Done = unknown> = L extends [
  infer I extends string,
  ...infer R extends string[],
]
  ? Merge<R, From, Done & Fields<I, From>>
  : { [K in keyof Done]: Done[K] };

type Selected<S> = S extends [infer L extends string, infer F extends string]
  ? [Items<L>, F extends `${string} UNION ${string}` ? Record<string, Row> : Sources<F>]
  : null;
type Returned<S extends string> = S extends `${infer Target} RETURNING ${infer L}`
  ? [Items<Flat<L>>, Sources<Target>]
  : null;
type Parsed<S extends string> = S extends `SELECT * FROM (${infer Q}`
  ? Parsed<Q>
  : S extends `SELECT ${infer R}`
    ? Selected<Split<R extends `DISTINCT ${infer D}` ? D : R>>
    : S extends
          | `INSERT ${"" | "OR IGNORE "}INTO ${infer R}`
          | `UPDATE ${infer R}`
          | `DELETE FROM ${infer R}`
      ? Returned<R>
      : null;
export type RowOf<S extends string> = (
  Parsed<Clean<S>> extends [infer L extends string[], infer From] ? Merge<L, From> : Row
) extends infer T extends object
  ? T
  : never;
export type ValueOf<S extends string> =
  Parsed<Clean<S>> extends [[infer I extends string, ...string[]], infer From]
    ? I extends `${string}*`
      ? SqlValue
      : Value<ExpressionOf<I>, From>
    : SqlValue;

type Unknown<T> = { [K in keyof T]: T[K] extends Missing<infer C> ? C : never }[keyof T];
export type Sql<S extends string> = [Unknown<RowOf<S>>] extends [infer C extends string]
  ? [C] extends [never]
    ? S
    : Missing<C>
  : never;
export type Claimed<T> = [T] extends [never] ? never : string;
