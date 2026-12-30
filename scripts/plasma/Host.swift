import UIKit
import JavaScriptCore

final class Node {
    let id: Int
    let kind: String
    var props: [String: Any] = [:]
    var children: [Node] = []
    var needsUpdate = true

    init(id: Int, kind: String) {
        self.id = id
        self.kind = kind
    }
}

final class Engine {
    private var nodes: [Int: Node] = [:]
    private(set) var roots: [Node] = []
    func replace(_ values: [[String: Any]], insets: UIEdgeInsets) {
        var next: [Int: Node] = [:]
        func read(_ value: [String: Any]) -> Node? {
            guard let id = value["id"] as? Int, let kind = value["kind"] as? String,
                  var props = value["props"] as? [String: Any],
                  let children = value["children"] as? [[String: Any]], next[id] == nil else { return nil }
            let node: Node
            if let old = nodes[id], old.kind == kind { node = old }
            else { node = Node(id: id, kind: kind) }
            next[id] = node
            if kind == "RNCSafeAreaView" {
                props["paddingTop"] = insets.top
                props["paddingBottom"] = insets.bottom
                props["paddingLeft"] = insets.left
                props["paddingRight"] = insets.right
            }
            node.needsUpdate = true
            node.props = props
            node.children = children.compactMap(read)
            return node
        }
        roots = values.compactMap(read)
        nodes = next
    }
    var paintChanges: [Node]? { nil }
    var onMeasure: (Int) -> CGRect? = { _ in nil }
    var onCommand: (Int, String, [Any]) -> Void = { _, _, _ in }
    let js = JSContext()!
    func step(_ event: String, _ id: Int, _ payload: [String: Any]) {
        js.objectForKeyedSubscript("dispatch")?.call(withArguments: [id, event, payload])
    }
}

@main
final class App: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        CounterProbe.shared.startMeasuring()
        return true
    }
}

final class Scene: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: scene)
        window.rootViewController = Screen()
        self.window = window
        window.makeKeyAndVisible()
    }
}

final class Screen: UIViewController {
    let engine = Engine()
    lazy var renderer = Renderer(root: view, engine: engine)
    private var latest: [[String: Any]] = []
    override func viewSafeAreaInsetsDidChange() {
        super.viewSafeAreaInsetsDidChange()
        engine.replace(latest, insets: view.safeAreaInsets)
        renderer.render()
    }
    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .white
        let js = engine.js
        js.exceptionHandler = { _, error in NSLog("Angular error %@ %@", error?.toString() ?? "", error?.objectForKeyedSubscript("stack")?.toString() ?? "") }
        let commit: @convention(block) ([[String: Any]]) -> Void = { [weak self] values in
            guard let self else { return }
            latest = values
            engine.replace(values, insets: view.safeAreaInsets)
            renderer.render()
        }
        let later: @convention(block) (JSValue, Double) -> Void = { callback, delay in
            DispatchQueue.main.asyncAfter(deadline: .now() + delay / 1000) { callback.call(withArguments: []) }
        }
        js.setObject(commit, forKeyedSubscript: "commit" as NSString)
        js.setObject(later, forKeyedSubscript: "later" as NSString)
        js.evaluateScript(try! String(contentsOf: Bundle.main.url(forResource: "main", withExtension: "js")!, encoding: .utf8))
    }
    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        renderer.render()
    }
}
