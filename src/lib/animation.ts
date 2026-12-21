/**
 * Entrance animations (a view that fades in as it mounts: screens, dialogs, toasts) run on the JS
 * driver. With React Native 0.89's C++ native Animated (`cxxNativeAnimatedEnabled`, on by default),
 * a native animation started in the commit that mounts its view was sometimes dropped, leaving the
 * view at opacity 0: blank, and untappable, since iOS skips views below 0.01 alpha. Loops on views
 * already on screen (pulses, typing dots) stay native. The web has no native driver either way.
 */
// ponytail: JS-driven 200 ms fades; try `true` again (on a simulator, push Home → Scan) after an RN upgrade.
export const ENTRANCE_NATIVE_DRIVER = false;
