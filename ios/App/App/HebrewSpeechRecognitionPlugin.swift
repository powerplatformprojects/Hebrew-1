import AVFoundation
import Capacitor
import Speech

@objc(HebrewSpeechRecognitionPlugin)
public class HebrewSpeechRecognitionPlugin: CAPPlugin {
    private var audioEngine: AVAudioEngine?
    private var recognitionRequest: SFSpeechAudioBufferRecognitionRequest?
    private var recognitionTask: SFSpeechRecognitionTask?
    private var speechRecognizer: SFSpeechRecognizer?

    @objc func start(_ call: CAPPluginCall) {
        stopRecognition()

        guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: "he-IL")) else {
            call.reject("Hebrew speech recognition is not available on this device.")
            return
        }

        speechRecognizer = recognizer
        guard recognizer.isAvailable else {
            call.reject("Hebrew speech recognition is temporarily unavailable.")
            return
        }

        SFSpeechRecognizer.requestAuthorization { [weak self] status in
            guard status == .authorized else {
                call.reject("Speech recognition permission was not granted.")
                return
            }

            AVAudioSession.sharedInstance().requestRecordPermission { granted in
                guard granted else {
                    call.reject("Microphone permission was not granted.")
                    return
                }

                DispatchQueue.main.async {
                    self?.beginRecognition(call: call)
                }
            }
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        stopRecognition()
        call.resolve()
    }

    @objc func status(_ call: CAPPluginCall) {
        let recognizer = SFSpeechRecognizer(locale: Locale(identifier: "he-IL"))
        call.resolve([
            "supported": recognizer != nil,
            "available": recognizer?.isAvailable ?? false
        ])
    }

    private func beginRecognition(call: CAPPluginCall) {
        let audioSession = AVAudioSession.sharedInstance()
        do {
            try audioSession.setCategory(.record, mode: .measurement, options: [.duckOthers, .allowBluetooth])
            try audioSession.setMode(.measurement)
            try audioSession.setActive(true, options: .notifyOthersOnDeactivation)
        } catch {
            call.reject("Could not activate the microphone: \(error.localizedDescription)")
            return
        }

        let engine = AVAudioEngine()
        let request = SFSpeechAudioBufferRecognitionRequest()
        request.shouldReportPartialResults = true
        if #available(iOS 13.0, *) {
            request.requiresOnDeviceRecognition = false
        }

        let inputNode = engine.inputNode
        let format = inputNode.outputFormat(forBus: 0)
        inputNode.installTap(onBus: 0, bufferSize: 1024, format: format) { [weak request] buffer, _ in
            request?.append(buffer)
        }

        audioEngine = engine
        recognitionRequest = request
        recognitionTask = speechRecognizer?.recognitionTask(with: request) { [weak self] result, error in
            if let result {
                self?.notifyListeners("partialResult", data: [
                    "text": result.bestTranscription.formattedString,
                    "isFinal": result.isFinal
                ])
            }

            if let error {
                self?.notifyListeners("recognitionError", data: [
                    "message": error.localizedDescription
                ])
                self?.stopRecognition()
            } else if result?.isFinal == true {
                self?.stopRecognition()
            }
        }

        do {
            try engine.start()
            call.resolve()
        } catch {
            stopRecognition()
            call.reject("Could not start speech recognition: \(error.localizedDescription)")
        }
    }

    private func stopRecognition() {
        audioEngine?.stop()
        audioEngine?.inputNode.removeTap(onBus: 0)
        recognitionRequest?.endAudio()
        recognitionTask?.cancel()
        audioEngine = nil
        recognitionRequest = nil
        recognitionTask = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }
}
