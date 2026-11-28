'use strict';

// Each bundled worker uses the Universal Chess Interface (UCI).
const engines = [
  { id: 'stockfish', name: 'Stockfish 18', script: 'stockfish/stockfish-18-lite-single.js', search: 'go movetime 350' },
  { id: 'adaptive', name: 'Adaptive Stockfish', script: 'stockfish/stockfish-18-lite-single.js', search: 'go movetime 350',
    elo: { min: 1320, max: 3190, fallback: 1500 } },
  { id: 'lozza', name: 'Lozza 11', script: 'lozza/lozza11.0.js', search: 'go movetime 350' },
];
