class AudioManager {
    constructor() {
        this.audioFiles = new Map();
    }
    
    async loadAudioFile(name, file) {
        // Tutaj będziemy ładować pliki audio
        this.audioFiles.set(name, URL.createObjectURL(file));
    }
    
    getAudioUrl(name) {
        return this.audioFiles.get(name);
    }
}