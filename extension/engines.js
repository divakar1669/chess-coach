'use strict';

// Each bundled worker uses the Universal Chess Interface (UCI).
const engines = [
  { id: 'stockfish', name: 'Stockfish 18', script: 'stockfish/stockfish-18-lite-single.js', search: 'go movetime 350' },
  { id: 'lozza', name: 'Lozza 11', script: 'lozza/lozza11.0.js', search: 'go movetime 350' },
];
