global class Datetime {
    global static Datetime now() {}
    global static Datetime newInstance(Long milliseconds) {}
    global static Datetime newInstance(Date date, Time time) {}
    global static Datetime newInstance(Integer year, Integer month, Integer day) {}
    global static Datetime newInstance(Integer year, Integer month, Integer day, Integer hour, Integer minute, Integer second) {}
    global static Datetime valueOf(String s) {}
    global static Datetime valueOf(Object o) {}
    global static Datetime parse(String s) {}
    global Date date() {}
    global Date dateGMT() {}
    global Time time() {}
    global Time timeGMT() {}
    global Date addDays(Integer days) {}
    global Date addMonths(Integer months) {}
    global Date addYears(Integer years) {}
    global Date addHours(Integer hours) {}
    global Date addMinutes(Integer minutes) {}
    global Date addSeconds(Integer seconds) {}
    global Integer day() {}
    global Integer dayGmt() {}
    global Integer month() {}
    global Integer monthGmt() {}
    global Integer year() {}
    global Integer yearGmt() {}
    global Integer hour() {}
    global Integer hourGmt() {}
    global Integer minute() {}
    global Integer minuteGmt() {}
    global Integer second() {}
    global Integer secondGmt() {}
    global Long getTime() {}
    global String format() {}
    global String format(String dateFormat) {}
    global String format(String dateFormat, String timezone) {}
    global String formatLong() {}
    global String formatGmt(String dateFormat) {}
}
