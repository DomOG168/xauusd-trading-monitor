V41 - Data-driven guards
1) Premium/Discount បង្ខំក្នុងកូដ (H4 30 candles EQ): BUY ក្នុង Discount, SELL ក្នុង Premium។
2) Killzone (London/NY តាមម៉ោង New York, DST ស្វ័យប្រវត្តិ): MARKET ក្រៅ Killzone = NO SETUP; LIMIT = ព្រមាន។
3) News blackout: បញ្ចូលម៉ោង News ក្នុង config.js NEWS_EVENTS (UTC)។ មិនមាន calendar ស្វ័យប្រវត្តិទេ។
4) ផ្ទៀងផ្ទាត់ជាមួយ OANDA candles: Entry ក្នុង 3xATR(H1) ពីតម្លៃបច្ចុប្បន្ន, SL >= 0.8xATR(M15), TP1 <= 3xATR(H1), Spread MARKET <= $1.00។
5) SL cap 0.30% ឥឡូវនៅកន្លែងតែមួយ (MAX_SL_PCT); លុប 0.40% ដែលមិនដំណើរការ; buffer ត្រូវនៅក្នុង cap។
6) TP Feasibility Score ដាក់ស្លាក AI self-score។
7) Scanner: Sweep អាចកើតក្នុង 3 candle ចុងក្រោយ មុន MSS/Displacement/FVG។
8) លុប check.js (កំណែចាស់)។
ដាក់ឱ្យប្រើ: ជំនួស index.html និង config.js។ មិនបាន run ជាមួយ OANDA/Gemini ពិត ឬ backtest ទេ។
