const React = require('react');
const { createRoot } = require('react-dom/client');
const App = require('./app').default;

const container = document.getElementById('root');
const root = createRoot(container);
root.render(<App />);
