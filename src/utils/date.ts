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
    range: "s"
    amount: number
}


export type TimeRange = TimeRangeMinute | TimeRangeSecond


export function addToDate(date: Date, range: TimeRange): Date {
    if (range.range == "min") {
        return new Date(date.getTime() + (range.amount * 60 * 1000));
    } else if (range.range == "s") {
        return new Date(date.getTime() + (range.amount * 1000));
    }

    throw new Error("Invalid time range")

}
