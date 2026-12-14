import type { Expect, Equal } from 'type-testing';

interface SQLType {
    readonly __sql: true
}

interface SQLTypeWithName<T extends string> extends SQLType {
    readonly __type: T
}

type SQLTypeAnnotation<A extends SQLType, AN> = A & { __annotation: true } & AN

export type SQLTypeFor<T extends SQLType> = T extends SQLTypeAnnotation<infer A, infer _B> ? SQLTypeFor<A> : T

export interface SQLTable<T extends string> extends SQLTypeWithName<"Table"> {
    readonly __name: T
}

export type SQLSerial = number & SQLTypeWithName<"Serial">

export type SQLVarChar<T extends number> = string & SQLTypeAnnotation<SQLTypeWithName<"Varchar">, { readonly __amount: T }>

export type SQLChar<T extends number> = string & SQLTypeAnnotation<SQLTypeWithName<"Char">, { readonly __amount: T }>

export type SQLText = string & SQLTypeWithName<"Text">

export type SQLUUID = string & SQLTypeWithName<"UUID">

export type SQLTimestampZ = Date & SQLTypeWithName<"TimestampZ">

type StringEnum = `${string}`;

export type SQLEnum<T extends StringEnum> = T & SQLTypeAnnotation<SQLTypeWithName<"Enum">, {
    readonly __enum: T
}>

export type SQLUnique<T extends SQLType> = SQLTypeAnnotation<T, { readonly __unique: true }>

export type SQLPrimaryKey<T extends SQLType> = SQLTypeAnnotation<SQLNotNull<T>, { readonly __primary_key: true }>

export type SQLNotNull<T extends SQLType> = Exclude<T, null>

export type SQLNull<T extends SQLType> = T | null

export type SQLDefault<T extends SQLType, D extends string> = SQLTypeAnnotation<T, { readonly __default: true, readonly __default_value: D }>


export function sql_text(str: string): SQLText {
    // noop
    return str as SQLText
}


export function sql_uuid(uuid: string): SQLUUID {

    //TODO

    return uuid as SQLUUID

}


export function sql_timestampZ(date: Date): SQLTimestampZ {

    //TODO

    return date as SQLTimestampZ

}

export function sql_serial(serial: number): SQLSerial {

    // noop
    return serial as SQLSerial

}

type BuildTuple<
    N extends number,
    T extends unknown[] = []
> = T["length"] extends N
    ? T
    : BuildTuple<N, [...T, unknown]>;

type LessThanOrEqual<
    A extends number,
    B extends number
> = BuildTuple<B> extends [
    ...BuildTuple<A>,
    ...unknown[]
]
    ? true
    : false;

type IsCompatible<
    Source extends number,
    Target extends number
> = LessThanOrEqual<Source, Target> extends true
    ? true
    : false;


export function sql_cast_var_char<
    From extends number,
    To extends number
>(
    value: SQLVarChar<From>,
): IsCompatible<From, To> extends true
    ? SQLVarChar<To>
    : never {
    // noop, just a type check thing
    return value as unknown as (IsCompatible<From, To> extends true
        ? SQLVarChar<To>
        : never)
}

const _t0_v = sql_cast_var_char<16, 255>(null as unknown as SQLVarChar<16>);

type _t0 = Expect<Equal<typeof _t0_v, SQLVarChar<255>>>;

const _t1_v = sql_cast_var_char<256, 255>(null as unknown as SQLVarChar<256>);

type _t1 = Expect<Equal<typeof _t1_v, never>>;



export function sql_varchar<T extends number>(str: string, len: T): SQLVarChar<T> {
    if (str.length > len) {
        throw new Error(`Invalid SQL VarChar creation: expected length to be at maximum ${len} but got ${str.length}`)
    }

    return str as SQLVarChar<T>
}


export function sql_char<T extends number>(str: string, len: T): SQLVarChar<T> {
    if (str.length != len) {
        throw new Error(`Invalid SQL Char creation: expected length to be exactly ${len} but got ${str.length}`)
    }

    return str as SQLVarChar<T>
}


