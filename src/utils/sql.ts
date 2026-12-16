import type { Expect, Equal } from 'type-testing';

interface SQLTypeRaw {
    readonly __sql: true
}

type SQLType<T, P, N extends string> = {
    readonly __name: N
    readonly __type: T
    readonly __peeled_type: P
} & SQLTypeRaw

type SQLTypeWithAnnotation<T, P, N extends string, A> = {
    readonly __name: N
    readonly __type: T
    readonly __peeled_type: P
    readonly __annotation: A

} & SQLTypeRaw


type SQLTypeAnnotation<T extends SQLTypeRaw, AN> = { readonly __type: T, readonly __annotation: true, readonly __sql_annotation: AN } & SQLTypeRaw

export type SQLTypeFor<T extends SQLTypeRaw> = T extends SQLTypeAnnotation<infer A, infer _B> ? SQLTypeFor<A> : T


export type SQLPeeledType<T extends SQLTypeRaw> = T extends SQLTypeAnnotation<infer A, infer _B> ? SQLPeeledType<A> : T extends SQLType<infer _S, infer P, infer _T> ? P : T


export type SQLTable<T extends string> = SQLType<{
    readonly __name: T
}, never, "Table">


export type SQLSerial = SQLType<number, number, "Serial">

type _p0 = Expect<Equal<SQLPeeledType<SQLSerial>, number>>;

export type SQLVarChar<T extends number> = SQLTypeWithAnnotation<string, string, "Varchar", { readonly __char_type: "varchar", readonly __amount: T }>

type _p1 = Expect<Equal<SQLPeeledType<SQLVarChar<12>>, string>>;

export type SQLChar<T extends number> = SQLTypeWithAnnotation<string, string, "Char", { readonly __char_type: "char", readonly __amount: T }>

type _p2 = Expect<Equal<SQLPeeledType<SQLChar<12>>, string>>;

export type SQLText = SQLType<string, string, "Text">

type _p3 = Expect<Equal<SQLPeeledType<SQLText>, string>>;

export type SQLUUID = SQLType<string, string, "UUID">

type _p4 = Expect<Equal<SQLPeeledType<SQLUUID>, string>>;

export type SQLTimestampZ = SQLType<Date, Date, "TimestampZ">

type _p5 = Expect<Equal<SQLPeeledType<SQLTimestampZ>, Date>>;

export type SQLBigIntPeeledType = bigint | number

export type SQLBigInt = SQLType<number | bigint, SQLBigIntPeeledType, "BigInt">

type _p6 = Expect<Equal<SQLPeeledType<SQLBigInt>, number | bigint>>;

export type SQLBoolean = SQLType<boolean, boolean, "Boolean">

type _p7 = Expect<Equal<SQLPeeledType<SQLBoolean>, boolean>>;

export type SQLInt = SQLType<number, number, "Int">

type _p8 = Expect<Equal<SQLPeeledType<SQLInt>, number>>;

type StringEnum = `${string}`;

export type SQLEnum<T extends StringEnum> = SQLTypeWithAnnotation<T, T, "Enum", {
    readonly __enum: T
}>

enum _pe {
    u = "u"
}

type _p9 = Expect<Equal<SQLPeeledType<SQLEnum<_pe>>, _pe>>;

export type SQLUnique<T extends SQLTypeRaw> = SQLTypeAnnotation<T, { readonly __unique: true }>

export type SQLPrimaryKey<T extends SQLTypeRaw> = SQLTypeAnnotation<SQLNotNull<T>, { readonly __primary_key: true }>

export type SQLNotNull<T extends SQLTypeRaw> = Exclude<T, null>

export type SQLNull<T extends SQLTypeRaw> = T | null

export type SQLDefault<T extends SQLTypeRaw, D extends string> = SQLTypeAnnotation<T, { readonly __default: true, readonly __default_value: D }>


export function sql_text(str: SQLPeeledType<SQLText>): SQLText {
    // noop
    return str as unknown as SQLText
}


function isUUID(value: string): boolean {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export function sql_uuid(uuid: SQLPeeledType<SQLUUID>): SQLUUID {

    if (!isUUID(uuid)) {
        throw new Error(`Invalid SQL UUID creation: ${uuid} is an invalid uuid`)
    }

    return uuid as unknown as SQLUUID

}

export function sql_bigint(int: SQLPeeledType<SQLBigInt>): SQLBigInt {
    // noop
    return int as unknown as SQLBigInt
}

export function sql_int(int: SQLPeeledType<SQLInt>): SQLInt {
    // noop
    return int as unknown as SQLInt

}

export function sql_enum<T extends StringEnum>(value: T): SQLEnum<T> {
    // noop
    return value as unknown as SQLEnum<T>

}

export function sql_peel<T extends SQLTypeRaw>(value: T): SQLPeeledType<T> {
    // noop
    return value as unknown as SQLPeeledType<T>
}

export function sql_no_annotation<T extends SQLTypeRaw>(value: T): SQLTypeFor<T> {
    // noop
    return value as unknown as SQLTypeFor<T>
}

export function sql_timestampZ(date: SQLPeeledType<SQLTimestampZ>): SQLTimestampZ {
    // noop
    return date as unknown as SQLTimestampZ

}

export function sql_serial(serial: SQLPeeledType<SQLSerial>): SQLSerial {
    // noop
    return serial as unknown as SQLSerial

}

export function sql_boolean(bool: SQLPeeledType<SQLBoolean>): SQLBoolean {
    // noop
    return bool as unknown as SQLBoolean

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



export function sql_varchar<T extends number>(str: SQLPeeledType<SQLVarChar<T>>, len: T): SQLVarChar<T> {
    if (str.length > len) {
        throw new Error(`Invalid SQL VarChar creation: expected length to be at maximum ${len} but got ${str.length}`)
    }

    return str as unknown as SQLVarChar<T>
}


export function sql_char<T extends number>(str: SQLPeeledType<SQLChar<T>>, len: T): SQLChar<T> {
    if (str.length != len) {
        throw new Error(`Invalid SQL Char creation: expected length to be exactly ${len} but got ${str.length}`)
    }

    return str as unknown as SQLChar<T>
}


