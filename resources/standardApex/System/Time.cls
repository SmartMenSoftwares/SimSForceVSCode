global class Time {
    global static Time newInstance(Integer hour, Integer minute, Integer second, Integer millisecond) {}
    global Integer hour() {}
    global Integer minute() {}
    global Integer second() {}
    global Integer millisecond() {}
    global Time addHours(Integer hours) {}
    global Time addMinutes(Integer minutes) {}
    global Time addSeconds(Integer seconds) {}
    global Time addMilliseconds(Integer milliseconds) {}
}
