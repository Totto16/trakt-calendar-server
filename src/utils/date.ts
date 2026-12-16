export function fixDate(dateNr: number): number {
    // sometimes the date is in seconds and not ms
    if (new Date(dateNr).getFullYear() < 2000) {
        return dateNr * 1000;
    }

    return dateNr
}


interface TimeRangeMinute {
    range: "min"
    amount: number
}

interface TimeRangeSecond {
    range: "sec"
    amount: number
}

interface TimeRangeDay {
    range: "day"
    amount: number
}

interface TimeRangeHour {
    range: "hour"
    amount: number
}

export type TimeRange = TimeRangeDay | TimeRangeHour | TimeRangeMinute | TimeRangeSecond


const MS_TO_S = 1000
const MIN_TO_S = 60
const HOUR_TO_MIN = 60
const DAY_TO_HOUR = 24

function assertNever(value: never): never {
    // eslint-disable-next-line @typescript-eslint/restrict-template-expressions
    throw new Error(`Unexpected value: ${value as unknown}`);
}

export function addToDateFrac(date: Date, range: TimeRange, frac: number): Date {
    if (range.range == "sec") {
        return new Date(date.getTime() + (range.amount * MS_TO_S * frac));
    } else if (range.range == "min") {
        return new Date(date.getTime() + (range.amount * MIN_TO_S * MS_TO_S * frac));
    } else if (range.range == "hour") {
        return new Date(date.getTime() + (range.amount * HOUR_TO_MIN * MIN_TO_S * MS_TO_S * frac));
        // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
    } else if (range.range == "day") {
        return new Date(date.getTime() + (range.amount * DAY_TO_HOUR * HOUR_TO_MIN * MIN_TO_S * MS_TO_S * frac));
    } else {
        assertNever(range)
    }

}



export function addToDate(date: Date, range: TimeRange): Date {
    return addToDateFrac(date, range, 1.0)
}
