// Fund 16 defense before the blue king using the southwestern shield.
// Check actual prefix movement and cash before trying its full continuation.
#define QIYUE_FOCUS_LIBRARY
#include "focus.cpp"

namespace shield {
using namespace focused;
struct Opening { Order plan,rawSeq; Exact result; int paid=0,cash=0,tools=0; };
Order reference;
int frontier=0, tested=0, wins=0, minimumPaid=10000;
unordered_set<u64> seen;
map<tuple<int,int,int>,Opening> openBank;
map<pair<int,int>,int> failures;
struct Partial { Order plan; int progress,stuck; };
map<pair<int,int>,Partial> partials;

Order rawOpening(const Order& plan) {
    Order seq;
    int keys[3]={},issued[3]={};
    for(size_t i=0;i<plan.size();i++) {
        int id=plan[i];
        if(id<0) {
            array<int,3> balance{keys[0],keys[1],keys[2]},buy{};
            for(size_t j=i+1;j<plan.size()&&plan[j]>=0;j++){
                int t=gtype[plan[j]];
                if(t==18)balance[1]++;
                if(t>=4&&t<=6&&--balance[t-4]<0){balance[t-4]=0;buy[t-4]++;}
            }
            for(int k=0;k<3;k++)for(int n=0;n<buy[k];n++) {
                if(issued[k]>=32)return {};
                seq.push_back(450+32*k+issued[k]++);keys[k]++;
            }
        } else {
            int t=gtype[id];
            if(t==18)keys[1]++;
            if(t>=4&&t<=6&&--keys[t-4]<0)return {};
            seq.push_back(id);
        }
    }
    return seq;
}

void tryRest(const Opening& opening) {
    bool taken[NT]={};
    for(int id:opening.plan)if(id>=0)taken[id]=true;
    for(int set=0;set<8;set++) {
        Order tail;
        for(int i=indexOf(reference,COIN)+1;i<int(reference.size());i++){
            int id=reference[i];
            if(id<0||!taken[id])tail.push_back(id);
        }
        auto restore=[&](Order ids,int anchor){
            Order missing;
            for(int id:ids)if(!taken[id]&&indexOf(tail,id)==int(tail.size()))missing.push_back(id);
            insertBefore(tail,missing,anchor);
        };
        restore({218},221);
        restore({171,396},set&1?154:199);
        restore({121,346},set&2?78:137);
        restore({84,309},set&4?96:73);
        restore({1,15,0},set&2?78:36);
        restore({108,107},137);
        restore({114,143,82,83},126);
        restore({93,94,319},set&1?78:96);
        Order plan=opening.plan;
        plan.insert(plan.end(),tail.begin(),tail.end());
        evaluatePlan(plan);
    }
}

void test(Order plan) {
    if(!seen.insert(hashOrder(plan)).second)return;
    auto seq=rawOpening(plan);
    if(seq.empty())return;
    ++tested;
    auto r=solve(seq);
    if(!r.complete){
        int id=r.at<int(seq.size())?seq[r.at]:-1;
        failures[{r.at,id}]++;
        if(r.at>frontier)frontier=r.at;
        int bits=0;
        for(int i=0;i<r.at;i++){
            if(seq[i]==128)bits|=1;
            if(seq[i]==150)bits|=2;
            if(seq[i]==98)bits|=4;
            if(seq[i]==94)bits|=8;
        }
        int merit=200*bits+3*r.at-int(seq.size());
        if(r.at>=30 && id>=0 && id<450){
            auto key=make_pair(bits,id);
            auto it=partials.find(key);
            if(it==partials.end()||it->second.progress<merit)
                partials.insert_or_assign(key,Partial{move(plan),merit,id});
        }
        return;
    }
    wins++;
    int cash=5,paid=0,tools=0;
    for(int id:seq) {
        int t=gtype[id];
        if(id>=450){cash-=sale[t-35];continue;}
        if(t>=8&&t<=12)cash-=goalPrice(t,id);
        if(t==17)cash+=10;
        if(t>=22&&t<=33){cash+=mnReward[t];paid+=mnReward[t];}
        if(t==12||t==19)tools++;
    }
    minimumPaid=min(paid,minimumPaid);
    auto key=make_tuple(paid,cash,tools);
    auto it=openBank.find(key);
    if(it==openBank.end()||r.score>it->second.result.score) {
        Opening op{move(plan),move(seq),r,paid,cash,tools};
        tryRest(op);
        openBank.insert_or_assign(key,move(op));
    }
}

int run(int argc,char** argv){
    if(argc!=5)throw runtime_error("shield_coin.exe ledger random_seed cases new_output_dir");
    init();loadbase();rng.seed(stoul(argv[2]));
    output=argv[4];if(!filesystem::create_directory(output))throw runtime_error("new output required");
    reference=compress(argv[1]);evaluatePlan(reference);
    if(record<=-INF)throw runtime_error("cannot reproduce full reference");
    Order original(reference.begin(),reference.begin()+indexOf(reference,220)+1);
    if(!solve(rawOpening(original)).complete)throw runtime_error("cannot reproduce coin checkpoint");
    const vector<Order> delayed={{218},{1},{108},{15,0,1},{218,1},{108,1},{}};
    const vector<Order> earnings={{},{199},{78},{159},{147},{199,78},{199,147},{199,159},{199,198,213}};
    int cases=stoi(argv[3]);
    for(int trial=0;trial<cases;trial++){
        Order p=original;
        int activeGem=sample({171,121,84});
        for(int id:{171,396,121,346,84,309})if(id!=activeGem)removeId(p,id);
        for(int id:delayed[ri(delayed.size())])removeId(p,id);
        auto funding=earnings[ri(earnings.size())];
        for(int id:funding) {
            int before=id==199||id==198||id==213?sample({215,440,123,93,128}):id==78?sample({61,94,124,128}):sample({173,93,82,128});
            insertBefore(p,{id},before);
        }
        int earlier=sample({124,141,142,82,83,98,114,143});
        insertBefore(p,{128},earlier);
        insertBefore(p,{98},220);
        // Optional center potions can fund the red fight in HP before the
        // shield-gate opens. They can also be left in place for the return.
        if(ri(2))insertBefore(p,{114},128);
        if(ri(3)==0)insertBefore(p,{143},128);
        if(ri(4)==0)insertBefore(p,{110},128);
        if(ri(4)==0)insertBefore(p,{137},sample({108,93,128}));
        int access=ri(4);
        Order room=ri(2)?Order{151,165,150}:Order{165,151,150};
        if(access==1)room.insert(room.begin(),167);
        if(access==2)room.insert(room.begin(),{-1,167});
        if(access==3)room.insert(room.begin(),154);
        insertBefore(p,room,98);
        if(ri(3)==0)insertBefore(p,{186},sample({185,169,128,150}));
        if(ri(3)==0)insertBefore(p,{154},sample({138,123,128,150}));
        if(ri(4)==0)removeId(p,sample({120,124,175}));
        if(ri(4)==0)insertBefore(p,{94},sample({121,61,45,128}));
        if(ri(4)==0)insertBefore(p,{61},sample({108,105,121,45,93}));
        if(ri(4)!=0) {
            // The unopened defense stall at 171 blocks the left-hand arrow.
            // Enter via the right arrow at 158 and clear 143 before 142/141.
            Order middle=ri(2)?Order{143,142,141}:Order{143,142,82,83,141};
            insertBefore(p,middle,sample({124,98,128}));
        }
        if(ri(3)==0)insertBefore(p,{143,128},sample({94,124,61,141}));
        if(ri(3)==0)insertBefore(p,{199,198,197,196,421,211},sample({165,150,98}));
        if(ri(7)==0)insertBefore(p,{-1,144},sample({128,98,220}));
        test(move(p));
    }
    for(int i=0;i<cases/2&&!partials.empty();i++) {
        auto it=partials.begin();
        advance(it,ri(partials.size()));
        Order p=it->second.plan;
        int stuck=it->second.stuck,at=indexOf(p,stuck);
        if(at>=int(p.size())||at<1)continue;
        int strategy=ri(10);
        if(strategy<2)localMove(p,false,at);
        else if(strategy==2)insertBefore(p,{sample({143,142,141,82,83,114,110,154,186,199,137,61,78})},stuck);
        else if(strategy==3&&stuck!=220)insertBefore(p,{stuck},p[min(int(p.size())-1,at+1+ri(10))]);
        else if(strategy==4)insertBefore(p,{sample({147,159,199,78,154,186,120,124})},p[max(1,at-1-ri(15))]);
        else if(strategy==5)insertBefore(p,{199,198,197,196,421,211},sample({165,150,98,220}));
        else if(strategy==6)insertBefore(p,{211},sample({150,98,220}));
        else if(strategy==7)insertBefore(p,{144},sample({128,98,220}));
        else if(strategy==8&&indexOf(p,128)<int(p.size()))insertBefore(p,{167,151,165,150},98);
        else localMove(p,false);
        if(p.empty()||p.back()!=220||count(p.begin(),p.end(),150)!=1||p.size()>75)continue;
        test(move(p));
    }
    ofstream report(output/"openings.tsv");
    report<<"paid\tcash\ttools_acquired\tcoin_hp\n";
    for(const auto& [key,op]:openBank){
        report<<op.paid<<'\t'<<op.cash<<'\t'<<op.tools<<'\t'<<op.result.score<<'\n';
        auto file=(output/("opening-"+to_string(op.paid)+"-"+to_string(op.cash)+"-"+to_string(op.tools))).string();
        if(!realSolve(op.rawSeq,file).complete)throw runtime_error("prefix reconstruction failed");
    }
    vector<pair<int,pair<int,int>>> stats;
    for(const auto& [key,n]:failures)stats.emplace_back(n,key);
    sort(stats.rbegin(),stats.rend());
    cerr<<"prefix trials "<<tested<<" completions "<<wins<<" best paid "<<minimumPaid<<" deepest failed "<<frontier<<"\n";
    for(int i=0;i<min(9,int(stats.size()));i++)cerr<<"failure after "<<stats[i].second.first<<" at "<<stats[i].second.second<<" count "<<stats[i].first<<"\n";
    if(!partials.empty()){
        auto it=max_element(partials.begin(),partials.end(),[](const auto& a,const auto& b){return a.second.progress<b.second.progress;});
        auto seq=rawOpening(it->second.plan);auto r=solve(seq);
        seq.resize(r.at);realSolve(seq,(output/"deep-prefix").string());
        cerr<<"deep prefix flags "<<it->first.first<<" next "<<it->second.stuck<<"\n";
    }
    return 0;
}
}
int main(int argc,char** argv){
    try{return shield::run(argc,argv);}
    catch(const exception& e){cerr<<e.what()<<"\n";return 2;}
}
