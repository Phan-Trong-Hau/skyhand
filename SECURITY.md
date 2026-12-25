# Security

Skyhand controls the real mouse and keyboard and sends pictures of the screen to Google. It has no release yet, so there are no older
versions to fix: a fix goes into `main`.

## Report a problem

Please do not describe the problem in public before it is fixed. If the repository's **Security** tab offers **Report a vulnerability**, use that.
If it does not, open an [issue](https://github.com/Phan-Trong-Hau/skyhand/issues) that says only that you have found a security problem, without details, and
ask for a private way to send them. Never include an API key, the link that Skyhand prints, or your session history.

## What counts

For example, a way to:

- act without the approval that the permission level asks for, or raise the level without the user;
- go on acting after STOP;
- open a session, or read the history or the screen, without the access code;
- read the API key through the page, the log or the history.

## What is already known

These are limits of the design. The documentation lists them under [Remaining risks](site/docs/en/safety-model.md#risks):

- the model can be talked into things by text on the screen, and at the Full level nobody approves what it does;
- programs that run as you can read the history and the key, and change the settings;
- the udev rule lets every program in your login session simulate a mouse and keyboard.
