import UIKit

@MainActor
final class CounterProbe: NSObject {
    static let shared = CounterProbe()
    private var start = 0.0
    private var tap = 0.0
    private var text = ""
    private var link: CADisplayLink?
    func startMeasuring() {
        start = CACurrentMediaTime()
        link = CADisplayLink(target: self, selector: #selector(frame))
        link?.add(to: .main, forMode: .common)
    }
    private func counter(_ view: UIView) -> String? {
        if view.isHidden || view.alpha == 0 { return nil }
        if let label = view.accessibilityLabel, label.hasPrefix("Tapped "), view.bounds.width > 0 { return label }
        for child in view.subviews {
            if let value = counter(child) { return value }
        }
        return nil
    }
    @objc private func frame() {
        guard let window = UIApplication.shared.connectedScenes.compactMap({ ($0 as? UIWindowScene)?.keyWindow }).first,
              let current = counter(window), current != text else { return }
        let now = CACurrentMediaTime()
        if text.isEmpty {
            let touch = CounterTouch(target: nil, action: nil)
            touch.didEnd = { [weak self] t in self?.tap = t }
            touch.cancelsTouchesInView = false
            touch.delaysTouchesEnded = false
            window.addGestureRecognizer(touch)
        }
        let elapsed = 1000 * (now - (text.isEmpty ? start : tap))
        text = current
        let path = NSHomeDirectory() + "/Documents/" + current.replacingOccurrences(of: " ", with: "_")
        try? String(elapsed).write(toFile: path, atomically: true, encoding: .utf8)
    }
}

private final class CounterTouch: UIGestureRecognizer {
    var didEnd: ((Double) -> Void)?
    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent) {
        didEnd?(CACurrentMediaTime())
        state = .failed
    }
}
