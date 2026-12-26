export class PasswordRequiredError extends Error {
  constructor() {
    super('비밀번호가 걸린 파일입니다. 비밀번호를 함께 보내 주세요.');
  }
}

export class WrongPasswordError extends Error {
  constructor() {
    super('비밀번호가 맞지 않습니다.');
  }
}
