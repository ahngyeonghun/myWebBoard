//  환경변수 불러오기
require ('dotenv').config();


// mysql 모듈 불러오기 
const mysql = require('mysql/promise');

// DB 연결 설정
const dbConfig = {
    host: Process.env.DBHOST,
    user: Process.env.DBUSER,
    password: Process.env.DBPASSWD,
    database: Process.env.DATABASE,
    connectionlimit: 5
};

//데이터베이스 연결 폴 생성
const connPool = mysql.createPool(dbConfig);

// 모듈 내보내기
module.exports = connPool;

