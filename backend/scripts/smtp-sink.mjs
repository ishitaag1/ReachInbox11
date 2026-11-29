// Local SMTP sink for offline testing (prints every received message's recipient + subject).
import { SMTPServer } from 'smtp-server';
const port = Number(process.env.SINK_PORT ?? 2525);
const server = new SMTPServer({
  authOptional: true,
  disabledCommands: ['STARTTLS'],
  onAuth: (_a, _s, cb) => cb(null, { user: 'sink' }),
  onData(stream, session, cb) {
    let raw = '';
    stream.on('data', (c) => (raw += c));
    stream.on('end', () => {
      const subject = /^Subject: (.*)$/m.exec(raw)?.[1];
      console.log(new Date().toISOString(), 'RCPT', session.envelope.rcptTo.map((r) => r.address).join(','), '|', subject);
      cb();
    });
  },
});
server.listen(port, () => console.log('smtp sink on', port));
