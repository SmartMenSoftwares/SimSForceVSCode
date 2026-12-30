global class Version {
    global Version(Integer major, Integer minor) {}
    global Version(Integer major, Integer minor, Integer patch) {}
    global Integer major() {}
    global Integer minor() {}
    global Integer patch() {}
    global Integer compareTo(Version other) {}
}
