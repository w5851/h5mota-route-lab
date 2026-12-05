// Exact permutations of selected interactions around a fixed itinerary. Each
// subset retains the best HP for every position and pair of tool counts.
#define QIYUE_FOCUS_LIBRARY
#include "focus.cpp"

namespace subset {
using namespace focused;
struct Action { Order ids; };
struct Trace { int previous, action; };
struct Mark { int pos,shoe,fly,hp,previous,action; };
struct Cell {
    State board;
    bool ready=false;
    vector<Mark> labels;
    void put(Mark m) {
        for(auto& v:labels)if(v.pos==m.pos&&v.shoe==m.shoe&&v.fly==m.fly) {
            if(m.hp>v.hp)v=m;
            return;
        }
        labels.push_back(m);
    }
};
struct Walk {
    int shoes=0,flies=0;
    vector<int> hp,source;
    int index(int pos,int shoe,int fly) const {return pos+N*(shoe+(shoes+1)*fly);}
};
long long cells=0,transitions=0;
Walk spread(const Cell& c,vector<Trace>& trace) {
    Walk w;
    for(auto& m:c.labels){w.shoes=max(w.shoes,m.shoe);w.flies=max(w.flies,m.fly);}
    int size=N*(w.shoes+1)*(w.flies+1);
    w.hp.assign(size,-INF);w.source.resize(size);
    priority_queue<pair<int,int>> queue;
    for(auto& m:c.labels) {
        bool dominated=false;
        for(auto& better:c.labels)if(m.pos==better.pos&&better.shoe>=m.shoe&&better.fly>=m.fly&&
            (better.shoe>m.shoe||better.fly>m.fly)&&better.hp>=m.hp){dominated=true;break;}
        if(dominated)continue;
        int at=w.index(m.pos,m.shoe,m.fly),parent=m.previous;
        if(m.action>=0) {parent=trace.size();trace.push_back({m.previous,m.action});}
        w.source[at]=parent;w.hp[at]=m.hp;queue.emplace(m.hp,at);
    }
    const int* damage=zone[c.board.ev/5];
    while(!queue.empty()) {
        auto [h,idx]=queue.top();queue.pop();
        if(w.hp[idx]!=h)continue;
        int pos=idx%N,sh=idx/N%(w.shoes+1),fl=idx/N/(w.shoes+1);
        auto step=[&](int next,int hp){
            if(hp<=0||hp<=w.hp[next])return;
            w.hp[next]=hp;w.source[next]=w.source[idx];queue.emplace(hp,next);
        };
        for(int d=0;d<4;d++){
            int q=adj[pos][d];
            if(q>=0&&(!c.board.m[q]||c.board.m[q]==2)&&direct(pos,q,d))step(w.index(q,sh,fl),h-damage[q]);
            q=jp[pos][d];
            if(q>=0&&sh&&!c.board.m[q])step(w.index(q,sh-1,fl),h);
        }
        if(fl&&pos!=112&&!c.board.m[224-pos])step(w.index(224-pos,sh,fl-1),h);
    }
    return w;
}

bool advanceBoard(State& board,const Action& group) {
    int id=group.ids.front(),t=gtype[id],p=gc[id],qty=group.ids.size();
    if(t>=35) {
        int kind=t-35;
        if(board.gold<sale[kind]*qty)return false;
        board.gold-=sale[kind]*qty;
        if(kind<3){board.k[kind]++;board.ev++;}
        for(int purchase:group.ids)board.done[purchase]=1;
        return true;
    }
    if(board.m[p]!=t||(stage[id]&&!board.done[p]))return false;
    if(t>=4&&t<=6){if(!board.k[t-4])return false;board.k[t-4]--;}
    if(t>=8&&t<=12){
        int price=goalPrice(t,id);if(board.gold<price)return false;
        board.gold-=price;
        if(t==8)board.atk++;if(t==9)board.def++;
        if(t==10)board.atk+=5;if(t==11)board.def+=5;
    }
    if(t>=22&&t<=34){
        if(fight(t,board)>=INF)return false;
        board.gold+=mnReward[t]*(1+board.coin);
        if(t>=30&&t<=33){board.m[t==30?88:t==31?219:t==32?23:166]=0;board.ev++;}
    }
    if(t==17)board.gold+=10;if(t==18)board.k[1]++;if(t==20)board.coin=1;
    if(t!=8&&t!=9||stage[id])board.m[p]=0;
    board.done[id]=1;board.ev++;
    return true;
}

void perform(const Cell& c,const Walk& w,const vector<Action>& acts,int a,Cell& dest) {
    int id=acts[a].ids.front(),t=gtype[id],qty=acts[a].ids.size();
    State after=c.board;
    if(!advanceBoard(after,acts[a]))return;
    auto target=[&](int tile) {
        for(int d=0;d<4;d++) {
            int pos=adj[tile][d^1];
            if(pos<0||!direct(pos,tile,d))continue;
            for(int fl=0;fl<=w.flies;fl++)for(int sh=0;sh<=w.shoes;sh++){
                int at=w.index(pos,sh,fl),h=w.hp[at];if(h<=0)continue;
                if(t>=22&&t<=34){State battle=c.board;battle.hp=h;h-=fight(t,battle);}
                if(t>=13&&t<=16)h+=pot[t];
                if(t==21)h*=2;if(t==38)h+=200*qty;
                if(h<=0&&id!=BOSS)continue;
                if(!dest.ready){dest.board=after;dest.ready=true;}
                dest.put({pos,sh+(t==12),fl+(t==19),h,w.source[at],a});
                if(t>=13&&t<=21){
                    h-=zone[c.board.ev/5][tile];
                    if(h>0)dest.put({tile,sh,fl,h,w.source[at],a});
                }
            }
        }
    };
    transitions++;
    if(t>=35){target(6);target(216);}else target(gc[id]);
}

int run(int argc,char** argv) {
    if(argc<4)throw runtime_error("subset.exe ledger cut_id output [movable IDs] [omit=IDs] [late=IDs] [add=IDs@anchor]");
    init();loadbase();output=argv[3];
    if(!filesystem::create_directory(output))throw runtime_error("output directory exists");
    int cut=stoi(argv[2]);
    Order full=readSteps(argv[1]),prefix;
    Order requested,omitted,late,newStops,removedStops,optional;
    bool cashOut=false;
    vector<pair<Order,int>> additions;
    auto numbers=[](const string& s){
        istringstream input(s);string v;Order result;
        while(getline(input,v,',')){
            int id=stoi(v);
            if(id<0||id>=546||id==BOSS||id==COIN)throw runtime_error("unsupported event ID");
            result.push_back(id);
        }
        return result;
    };
    for(int j=4;j<argc;j++){
        string arg=argv[j];
        if(arg.rfind("omit=",0)==0)omitted=numbers(arg.substr(5));
        else if(arg.rfind("late=",0)==0)late=numbers(arg.substr(5));
        else if(arg.rfind("shop=",0)==0)newStops=numbers(arg.substr(5));
        else if(arg.rfind("skipshop=",0)==0)removedStops=numbers(arg.substr(9));
        else if(arg.rfind("optional=",0)==0)optional=numbers(arg.substr(9));
        else if(arg=="cashout")cashOut=true;
        else if(arg.rfind("add=",0)==0){
            auto at=arg.find('@');
            if(at==string::npos)throw runtime_error("missing insertion anchor");
            additions.push_back({numbers(arg.substr(4,at-4)),stoi(arg.substr(at+1))});
        } else requested.push_back(stoi(arg));
    }
    bool edited=!omitted.empty()||!late.empty()||!additions.empty()||!newStops.empty()||!removedStops.empty();
    bool branch=edited||!optional.empty()||cashOut;
    for(int id:optional)if(indexOf(requested,id)==int(requested.size()))requested.push_back(id);
    if(edited){
        auto plan=compress(argv[1]);
        if(cut>=0)throw runtime_error("edited itineraries start from the title");
        for(int anchor:removedStops){
            int at=indexOf(plan,anchor);
            if(at>0&&at<int(plan.size())&&plan[at-1]==-1)plan.erase(plan.begin()+at-1);
        }
        for(int anchor:newStops)insertBefore(plan,{-1},anchor);
        for(int id:omitted)removeId(plan,id);
        for(auto& [ids,anchor]:additions)insertBefore(plan,ids,anchor);
        if(!late.empty()){
            int at=indexOf(plan,COIN)+1;
            if(at>=int(plan.size()))throw runtime_error("missing coin");
            insertBefore(plan,late,plan[at]);
            for(int id:late)if(indexOf(requested,id)==int(requested.size()))requested.push_back(id);
        }
        int change=0,debt=0;
        qGoldAllowance=200;
        bool assembled=expand(plan,full,change,debt);
        qGoldAllowance=0;
        if(!assembled){cout<<"unreachable shop or stat order\n";return 0;}
    }
    State beginning;
    Mark initial{217,0,0,500,-1,-1};
    if(cut>=0){
        ifstream in(argv[1]);string line;getline(in,line);getline(in,line);
        while(getline(in,line)){
            istringstream row(line);int id;array<int,12> mark;
            if(!(row>>id))continue;for(int& v:mark)if(!(row>>v))throw runtime_error("bad ledger");
            if(!advanceBoard(beginning,{{id}}))throw runtime_error("illegal prefix");
            initial={mark[1],mark[9],mark[10],mark[2],-1,-1};prefix.push_back(id);
            if(id==cut)break;
        }
        if(prefix.empty()||prefix.back()!=cut)throw runtime_error("prefix cut not found");
    }
    vector<Action> acts;Order spine,movable;
    vector<int> phase,shoppingPhase;
    bool afterCoin=beginning.coin;
    int cashId=-1,requiredMask=0,firstHeal=-1;
    for(size_t i=prefix.size();i<full.size();i++){
        if(gtype[full[i]]!=38)continue;
        size_t last=i+1;while(last<full.size()&&gtype[full[last]]==38)last++;
        if(last-i>=7)cashId=full[i];
        i=last-1;
    }
    if(cashOut&&cashId<0)throw runtime_error("no final bulk heal in the remaining itinerary");
    bool pastCash=false;
    if(requested.size()>24)throw runtime_error("at most 24 independent interactions");
    for(size_t i=prefix.size();i<full.size();){
        int id=full[i++];Action a{{id}};
        if(gtype[id]==38)while(i<full.size()&&gtype[full[i]]==38)a.ids.push_back(full[i++]);
        int act=acts.size();acts.push_back(move(a));
        if(find(requested.begin(),requested.end(),id)==requested.end())spine.push_back(act);
        else {
            if(id==BOSS||id==COIN||id>=546)throw runtime_error("unsupported movable action");
            phase.push_back(!beginning.coin&&gtype[id]>=22&&gtype[id]<=33?int(afterCoin):-1);
            int type=gtype[id];
            bool changesCash=(type>=8&&type<=12)||type==17||(type>=22&&type<=33)||type>=35;
            shoppingPhase.push_back(cashOut&&changesCash?int(pastCash):-1);
            if(find(optional.begin(),optional.end(),id)==optional.end())requiredMask|=1<<movable.size();
            movable.push_back(act);
        }
        if(id==COIN)afterCoin=true;
        if(id==cashId){pastCash=true;firstHeal=act;}
    }
    if(movable.size()!=requested.size()&&edited){
        cout<<"proposed interactions absent after deriving purchases\n";return 0;
    }
    if(movable.size()!=requested.size()||spine.empty()||acts[spine.back()].ids.front()!=BOSS)throw runtime_error("incomplete movable set");
    vector<int> cashActions(52,-1);
    if(cashOut){
        for(int qty=1;qty<=51-(cashId-546);qty++){
            Action form;
            for(int k=0;k<qty;k++)form.ids.push_back(cashId+k);
            cashActions[qty]=acts.size();acts.push_back(move(form));
        }
    }
    int beforeCoinMask=0,beforeCashMask=0;
    for(int j=0;j<int(movable.size());j++){
        if(phase[j]==0)beforeCoinMask|=1<<j;
        if(shoppingPhase[j]==0)beforeCashMask|=1<<j;
    }
    beforeCoinMask&=requiredMask;beforeCashMask&=requiredMask;
    map<int,Cell> layer,next;
    layer[0].ready=true;layer[0].board=beginning;layer[0].put(initial);
    vector<Trace> trace;
    auto start=Clock::now();
    pastCash=false;
    for(size_t i=0;i<spine.size();i++) {
        while(!layer.empty()){
            if(trace.size()>6000000||layer.size()+next.size()>160000){
                cout<<"frontier limit at "<<cells<<" cells\n";return 0;
            }
            auto entry=layer.extract(layer.begin());
            int mask=entry.key();
            Cell& cell=entry.mapped();
            if(!cell.ready)continue;
            cells++;
            Walk w=spread(cell,trace);
            for(int j=0;j<int(movable.size());j++)if(!(mask&(1<<j))&&(phase[j]<0||phase[j]==cell.board.coin)&&
                (shoppingPhase[j]<0||shoppingPhase[j]==int(pastCash)))
                perform(cell,w,acts,movable[j],layer[mask|(1<<j)]);
            if(i+1<spine.size()||(mask&requiredMask)==requiredMask){
                int action=spine[i];
                if(acts[action].ids.front()==COIN&&(mask&beforeCoinMask)!=beforeCoinMask)continue;
                if(cashOut&&action==firstHeal&&(mask&beforeCashMask)!=beforeCashMask)continue;
                if(cashOut&&action==firstHeal) {
                    int qty=min(51-(cashId-546),cell.board.gold/5);
                    if(qty>0)perform(cell,w,acts,cashActions[qty],next[mask]);
                } else perform(cell,w,acts,action,next[mask]);
            }
        }
        layer.swap(next);
        if(spine[i]==firstHeal)pastCash=true;
    }
    const Mark* m=nullptr;
    for(auto& [mask,cell]:layer){
        if(!cell.labels.empty())reached++;
        for(auto& node:cell.labels)if(!m||m->hp<node.hp)m=&node;
    }
    if(!m){
        if(!branch)throw runtime_error("reference path disappeared");
        cout<<"unreachable with these movements\n";return 0;
    }
    Order selected{m->action};
    for(int j=m->previous;j>=0;j=trace[j].previous)selected.push_back(trace[j].action);
    Order sequence=prefix;
    for(auto it=selected.rbegin();it!=selected.rend();it++)
        sequence.insert(sequence.end(),acts[*it].ids.begin(),acts[*it].ids.end());
    auto strict=realSolve(sequence);
    if(!strict.complete||strict.score<m->hp)throw runtime_error("best fixed order cannot reproduce subset score");
    const auto baseline=realSolve(full);
    if((!branch&&!baseline.complete)||(!cashOut&&baseline.complete&&strict.score<baseline.score))throw runtime_error("original path missing from subset");
    freeze(sequence,{},strict.score);
    cerr<<"cells "<<cells<<" transitions "<<transitions<<" model "<<m->hp<<" full "<<strict.score<<"\n";
    proposals=transitions;evaluations=cells;strictChecks=2;
    publishStatus("finished",int(chrono::duration_cast<chrono::seconds>(Clock::now()-start).count()));
    return 0;
}
}
int main(int argc,char** argv){
    try{return subset::run(argc,argv);}
    catch(const exception& e){cerr<<e.what()<<"\n";return 2;}
}
