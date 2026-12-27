import {launch,options} from './local-host.js'
import {irc} from './irc.js'
const settings=options(process.argv.slice(2))
await launch(irc,{},settings)
