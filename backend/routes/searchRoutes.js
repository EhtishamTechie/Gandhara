const express = require('express');
const { suggest, search } = require('../controllers/searchController');

const router = express.Router();

router.get('/suggest', suggest); // Navbar autocomplete (max 10 mixed results)
router.get('/', search);         // Full, paginated results page

module.exports = router;
