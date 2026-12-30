global class Crypto {
    global static Blob generateDigest(String algorithm, Blob input) {}
    global static Blob encryptWithManagedIV(String algorithm, Blob privateKey, Blob input) {}
    global static Blob decryptWithManagedIV(String algorithm, Blob privateKey, Blob ivAndCipherText) {}
    global static Blob encrypt(String algorithm, Blob privateKey, Blob initializationVector, Blob input) {}
    global static Blob decrypt(String algorithm, Blob privateKey, Blob initializationVector, Blob input) {}
    global static Blob signWithCertificate(String algorithm, String certName, Blob input) {}
    global static Blob sign(String algorithm, Blob privateKey, Blob input) {}
    global static Boolean verify(String algorithm, Blob publicKey, Blob signature, Blob input) {}
    global static Blob generateAESKey(Integer keyLength) {}
    global static Blob generateRSAKeyPair() {}
}
