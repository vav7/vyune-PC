/* @refresh reload */
import { render } from 'solid-js/web';
import './styles/fonts.css';
import './styles/tokens.css';
import './styles/app.css';
import './styles/scene.css';
import './styles/layout.css';
import './styles/catalog.css';
import './styles/releases.css';
import './styles/controls.css';
import './styles/stage.css';
import './styles/panels.css';
import './styles/search.css';
import './styles/variants.css';
import './styles/lyrics.css';
import './styles/dock.css';
import './styles/optics.css';
import './styles/playerMotion.css';
import App from './App';

const root = document.getElementById('root');
if (root) {
  render(() => <App />, root);
}
