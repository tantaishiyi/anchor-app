import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

// 不用 StrictMode：本应用有"全局快捷键注册 / 提醒引擎"等单例副作用，
// StrictMode 在开发期会重复执行 effect，反而引入重复注册。
ReactDOM.createRoot(document.getElementById('root')!).render(<App />);
