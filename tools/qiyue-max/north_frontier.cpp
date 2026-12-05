// Build a northern ending from the board state at a recorded checkpoint.
// Independent doors, fights, shop visits and item pickups can be interleaved.
#define QIYUE_FOCUS_LIBRARY
#include "focus.cpp"

namespace {
using namespace focused;
struct Step { int parent, id, count; };
struct Node { State s; int trace=-1; double rank=0; };
vector<Step> history;
Order prefix, goals;
int width, fee, maxDepth, candidateChecks=0;
int baseScore;
unordered_set<u64> seenFinishes;
struct Candidate { Node node; Step step; };

void loadStart(const string& file,int cut,State& state) {
    ifstream in(file);
    string line;
    getline(in,line);getline(in,line);
    Nav zero{};
    while(getline(in,line)) {
        istringstream input(line);
        int id;
        array<int,12> snapshot{};
        if(!(input>>id))continue;
        for(int& field:snapshot)if(!(input>>field))throw runtime_error("bad checkpoint ledger");
        apply(state,id,zero,{state.pos,0,3,0,id<450?gc[id]:216,0},nullptr);
        if(id>=546)state.treas++;
        state.pos=snapshot[1];state.hp=snapshot[2];state.atk=snapshot[3];state.def=snapshot[4];state.gold=snapshot[5];
        copy_n(snapshot.begin()+6,3,state.k);state.shoe=snapshot[9];state.fly=snapshot[10];state.ev=snapshot[11];
        prefix.push_back(id);
        if(id==cut)return;
    }
    throw runtime_error("reference does not reach requested cut");
}
int nextPurchase(const State& s,int type) {
    int first=450+32*type, cap=type==3?51:32;
    for(int i=0;i<cap;i++)if(!s.done[first+i])return first+i;
    return -1;
}

u64 fingerprint(const State& s) {
    u64 bag=s.shoe+16ull*(s.fly+2ull*(s.gold+512ull*(s.k[0]+5*(s.k[1]+5*s.k[2]))));
    return s.mapHash^mixer(bag)^mixer(s.pos+256ull*(s.ev+256ull*(s.atk+32*(s.def+32*s.treas))));
}
bool available(const State& s,int id) {
    if(s.done[id])return false;
    int t=gtype[id],p=gc[id];
    if(s.m[p]!=t||(stage[id]&&!s.done[p]))return false;
    if(t>=4&&t<=6)return s.k[t-4]>0;
    if(t>=8&&t<=12)return s.gold>=goalPrice(t,id);
    if(t==21)return s.atk==27&&s.def==27&&s.treas>0&&s.gold<20;
    if(t==34)return s.water&&s.atk==27&&s.def==27;
    return t<22 || fight(t,s)<INF;
}

// Rank siblings by remaining settlement potential. This estimate is used for
// beam selection only. Every saved ledger is reconstructed by the strict DP.
double estimate(const State& s) {
    int credit=s.gold, hp=0, spent=0, needed=0;
    int factor=s.water?1:2;
    for(int id:goals)if(!s.done[id]) {
        int t=gtype[id];
        if(t>=8&&t<=11){spent+=goalPrice(t,id);needed++;}
        if(t>=13&&t<=16)hp+=pot[t]*(id==9?1:factor);
        if(t==17)credit+=10;
        if(t>=22&&t<=33){
            State best=s;best.atk=27;best.def=27;best.hp=0;
            int reward=mnReward[t]*2, damage=fight(t,best);
            if(t==26)damage+=int(min(s.hp,2000)*.21);
            if(reward*40>damage){credit+=reward;hp-=damage*factor;}
        }
    }
    int purse=max(0,credit-spent);
    double score=s.hp*factor+hp+200*(purse/5)*factor+9*(purse%5);
    score+=s.shoe*92+s.fly*176+s.k[0]*36+s.k[1]*76+s.k[2]*85;
    score-=needed*28;
    if(s.water)score-=manh(s.pos,BOSS)*21;
    return score;
}

void considerFinish(const Node& last) {
    if(last.s.hp<record-420)return;
    Order reverseTail;
    for(int j=last.trace;j!=-1;j=history[j].parent) {
        auto step=history[j];
        for(int k=step.count-1;k>=0;k--)reverseTail.push_back(step.id+k);
    }
    Order plan=prefix;
    plan.insert(plan.end(),reverseTail.rbegin(),reverseTail.rend());
    plan.push_back(BOSS);
    if(!seenFinishes.insert(hashOrder(plan)).second)return;
    candidateChecks++;
    auto s=realSolve(plan);
    if(s.complete&&s.score>record)freeze(plan,{},s.score);
}

void searchFrom(const Node& start) {
    vector<Node> beam{start};
    for(int layer=0;layer<maxDepth&&!beam.empty();layer++) {
        vector<Candidate> next;
        unordered_map<u64,size_t> distinct;
        for(const Node& node:beam) {
            const State& s=node.s;
            auto& nav=navFor(s,fee,2*fee);
            auto action=[&](int id,int target,int qty) {
                int t=gtype[id];
                for(int dir=0;dir<4;dir++) {
                    int stand=adj[target][dir^1];
                    if(stand<0||nav.cost[stand]>=INF||!direct(stand,target,dir)||nav.loss[stand]>=s.hp)continue;
                    bool item=t>=13&&t<=21;
                    for(int enter=0;enter<=int(item);enter++) {
                        Node result=node;
                        Path path{stand,dir,item?(enter?2:1):3,0,target,enter?zone[s.ev/5][target]:0};
                        apply(result.s,id,nav,path,nullptr);
                        if(t==38) {
                            result.s.treas+=qty;
                            result.s.gold-=(qty-1)*5;
                            result.s.hp+=(qty-1)*200;
                            for(int k=1;k<qty;k++)result.s.done[id+k]=1;
                        }
                        proposals++;
                        if(id==BOSS){considerFinish(result);continue;}
                        if(result.s.hp<=0)continue;
                        u64 key=fingerprint(result.s);
                        auto [it,inserted]=distinct.emplace(key,next.size());
                        if(!inserted&&next[it->second].node.s.hp>=result.s.hp)continue;
                        result.rank=estimate(result.s);
                        Candidate c{move(result),{node.trace,id,qty}};
                        if(inserted)next.push_back(move(c));else next[it->second]=move(c);
                    }
                }
            };
            for(int id:goals)if(available(s,id))action(id,gc[id],1);
            for(int type=0;type<4;type++) {
                if(type<3&&(s.k[type]>=1||s.water))continue;
                if(type<3&&none_of(goals.begin(),goals.end(),[&](int g){return !s.done[g]&&gtype[g]==4+type;}))continue;
                if(s.gold<sale[type])continue;
                int id=nextPurchase(s,type);
                if(id<0)continue;
                int qty=type==3?min(51-s.treas,s.gold/5):1;
                if(type==3&&(qty<1||(!s.treas&&qty<15)))continue;
                for(int merchant:{6,216})action(id,merchant,qty);
            }
        }
        evaluations+=next.size();
        size_t keep=min(next.size(),size_t(width));
        if(keep<next.size())nth_element(next.begin(),next.begin()+keep,next.end(),
            [](const Candidate& a,const Candidate& b){return a.node.rank>b.node.rank;});
        beam.clear();
        for(size_t i=0;i<keep;i++) {
            auto& candidate=next[i];
            candidate.node.trace=history.size();
            history.push_back(candidate.step);
            beam.push_back(move(candidate.node));
        }
    }
}

int run(int argc,char** argv) {
    if(argc!=6)throw runtime_error("north_frontier.exe ledger cut_id width shoe_fee new_output_dir");
    init();loadbase();
    int cut=stoi(argv[2]);width=stoi(argv[3]);fee=stoi(argv[4]);output=argv[5];
    if(width<1||fee<1||!filesystem::create_directory(output))throw runtime_error("invalid frontier settings");
    Order all=readSteps(argv[1]);
    auto baseline=realSolve(all);
    if(!baseline.complete)throw runtime_error("input path cannot be repeated");
    baseScore=baseline.score;
    freeze(all,{},baseScore);
    Node start;
    loadStart(argv[1],cut,start.s);
    bool chosen[NT]={};
    auto choose=[&](int id){if(id<450&&!start.s.done[id]&&!chosen[id]){chosen[id]=true;goals.push_back(id);}};
    for(int id:all)choose(id);
    for(int id:{2,5,19,22,27,40,42,44,46,51,52,53,56,57,58,63,65,69})choose(id);
    maxDepth=int(goals.size())+4;
    auto begin=Clock::now();
    searchFrom(start);
    strictChecks=candidateChecks;
    publishStatus("finished",int(chrono::duration_cast<chrono::seconds>(Clock::now()-begin).count()));
    return 0;
}
}
int main(int argc,char** argv) {
    try{return ::run(argc,argv);}
    catch(const exception& e){cerr<<e.what()<<"\n";return 2;}
}
