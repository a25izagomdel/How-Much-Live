
const express = require('express');

const {
    register,
    list,
    find,
    unregister
} = require('../controllers/service.controller');
const { requireManagerPassword } = require('../middleware/auth');

const router = express.Router();

router.post('/register', requireManagerPassword, register);

router.get('/', list);

router.get('/:name', find);

router.delete('/:name', requireManagerPassword, unregister);

module.exports = router;
