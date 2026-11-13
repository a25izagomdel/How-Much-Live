
const express = require('express');

const {
    register,
    list,
    find,
    unregister
} = require('../controllers/service.controller');

const router = express.Router();

router.post('/register', register);

router.get('/', list);

router.get('/:name', find);

router.delete('/:name', unregister);

module.exports = router;
