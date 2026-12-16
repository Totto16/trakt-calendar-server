export function fixDate(dateNr: number): number {
    // sometimes the date is in seconds and not ms
    if (new Date(dateNr).getFullYear() < 2000) {
        return dateNr * 1000;
    }

    return dateNr
}


type TimeRangeMinute = {
    range: "min"
    amount: number
}

type TimeRangeSecond = {
    range: "sec"
    amount: number
}

type TimeRangeDay = {
    range: "day"
    amount: number
}

type TimeRangeHour = {
    range: "hour"
    amount: number
}

export type TimeRange = TimeRangeDay | TimeRangeHour | TimeRangeMinute | TimeRangeSecond


const MS_TO_S = 1000
const MIN_TO_S = 60
const HOUR_TO_MIN = 60
const DAY_TO_HOUR = 24

export function addToDateFrac(date: Date, range: TimeRange, frac: number): Date {
    if (range.range == "sec") {
        return new Date(date.getTime() + (range.amount * MS_TO_S * frac));
    } else if (range.range == "min") {
        return new Date(date.getTime() + (range.amount * MIN_TO_S * MS_TO_S * frac));
    } else if (range.range == "hour") {
        return new Date(date.getTime() + (range.amount * HOUR_TO_MIN * MIN_TO_S * MS_TO_S * frac));
    } else if (range.range == "day") {
        return new Date(date.getTime() + (range.amount * DAY_TO_HOUR * HOUR_TO_MIN * MIN_TO_S * MS_TO_S * frac));
    }

    throw new Error("Invalid time range")
}



export function addToDate(date: Date, range: TimeRange): Date {
    return addToDateFrac(date, range, 1.0)
}
