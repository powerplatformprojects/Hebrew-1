import SwiftUI
import Capacitor

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        HebrewSpeechBridgeViewController()
    }

    final class HebrewSpeechBridgeViewController: CAPBridgeViewController {
        override func capacitorDidLoad() {
            bridge?.registerPluginType(HebrewSpeechRecognitionPlugin.self)
        }
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}
