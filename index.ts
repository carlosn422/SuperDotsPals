import { registerRootComponent } from 'expo';
import { AppRegistry } from 'react-native';
import App from './App';
import CarPlayHost from './CarPlayHost';

registerRootComponent(App);
// Started by the CarPlay scene as a headless surface; it runs the call shown on the car screen.
AppRegistry.registerComponent('carplay', () => CarPlayHost);
